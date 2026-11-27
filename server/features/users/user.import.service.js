import { query, withTransaction } from "../../db/pool.js";
import { badRequest, conflict, forbidden } from "../../lib/http-error.js";
import { deleteUserCardRow, listUserCards, setMasterCard } from "../accounts/account.repository.js";
import { writeAudit } from "../audit/audit.repository.js";
import { addUserCard, createUser, editUser, reactivateUserCard } from "./user.service.js";
import { isAdminRole } from "../../lib/roles.js";

const MAX_ROWS = 500;
const DEFAULT_PASSWORD = "123456Ab";

// Two concurrent imports must not both demote the last two admins, so the
// remaining admin rows stay locked until the demotion commits.
const refuseLastAdminDemotion = async (execute, adminRoleId) => {
  const admins = await execute(
    `SELECT _id
     FROM tbl_users
     WHERE role_id = $1
       AND is_deleted IS NOT TRUE
     ORDER BY _id
     FOR UPDATE`,
    [adminRoleId],
  );
  if (admins.rows.length <= 1) {
    throw conflict("LAST_ADMIN", "Cannot demote the last active admin");
  }
};

// CSV import may assign the normal admin and front-desk roles, never the
// protected super admin role created by /setup.
const IMPORTABLE_ROLES = ["admin", "receptionist", "user"];

const roleMap = async () => {
  const rows = await query(
    `SELECT _id, lower(role_name) AS name
     FROM tbl_role
     WHERE is_deleted IS NOT TRUE
       AND lower(role_name) = ANY($1::text[])`,
    [IMPORTABLE_ROLES],
  );
  return new Map(rows.rows.map((row) => [row.name, row._id]));
};

// One query for the whole file instead of one lookup per row.
const existingEmployees = async () => {
  const rows = await query(
    `SELECT _id, lower(btrim(employee_id)) AS key, role_id
     FROM tbl_users
     WHERE type = 'employee'
       AND is_deleted IS NOT TRUE
       AND coalesce(btrim(employee_id), '') <> ''`,
  );
  return new Map(rows.rows.map((row) => [row.key, row]));
};

const text = (value) => String(value ?? "").trim();

const cardPayload = (row) => {
  const cardNumber = text(row.card_number);
  const cardNumber2 = text(row.card_number_2);
  return {
    ...(cardNumber ? { card_number: cardNumber } : {}),
    ...(cardNumber2 ? { card_number_2: cardNumber2 } : {}),
  };
};

const desiredCardList = (row) => {
  const seen = new Set();
  const list = [];
  for (const raw of [row.card_number, row.card_number_2]) {
    const value = text(raw);
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(value);
  }
  return list;
};

// Overwrite mode replaces the user's card set when card columns are present in
// the CSV, so users with 2 existing cards can be updated without hitting CARD_LIMIT.
const syncOverwriteCards = async (userId, row, principal, execute) => {
  if (!Object.hasOwn(row, "card_number") && !Object.hasOwn(row, "card_number_2")) return;
  const desired = desiredCardList(row);
  const desiredKeys = new Set(desired.map((value) => value.toLowerCase()));
  const existingCards = await listUserCards(userId, execute);

  for (const card of existingCards) {
    if (desiredKeys.has(card.card_number.trim().toLowerCase())) continue;
    const deleted = await deleteUserCardRow(userId, card.id, execute);
    if (!deleted) continue;
    await setMasterCard(deleted.card_number, false, principal?._id, execute);
    await writeAudit(
      {
        principal,
        action: "user.card.delete",
        entityType: "user",
        entityId: userId,
        oldValues: { card_id: deleted.id, status: deleted.status, card: deleted.card_number },
      },
      execute,
    );
  }

  const remaining = await listUserCards(userId, execute);
  const byKey = new Map(remaining.map((card) => [card.card_number.trim().toLowerCase(), card]));
  for (const cardNumber of desired) {
    const match = byKey.get(cardNumber.toLowerCase());
    if (!match) {
      await addUserCard(userId, cardNumber, { execute, principal });
    } else if (match.status === "lost") {
      await reactivateUserCard(userId, match.id, principal, { execute });
    }
  }
};

const ALLOWED_MODES = ["skip", "overwrite", "update"];

export const importUsers = async (
  { rows, mode = "skip" },
  principal,
  { runTransaction = withTransaction, loadRoles = roleMap, loadExisting = existingEmployees } = {},
) => {
  if (!isAdminRole(principal?.role)) throw forbidden();
  if (!Array.isArray(rows) || !rows.length) throw badRequest("INVALID_IMPORT", "The CSV has no data rows");
  if (rows.length > MAX_ROWS) throw badRequest("INVALID_IMPORT", `Maximum ${MAX_ROWS} rows per import`);
  if (!ALLOWED_MODES.includes(mode)) throw badRequest("INVALID_IMPORT", "Mode must be skip, overwrite, or update");

  const roles = await loadRoles();
  const existing = await loadExisting();
  const seen = new Set();
  const result = { created: 0, updated: 0, skipped: 0, failed: 0, errors: [] };

  // The whole file is one unit of work, but a bad row must not discard the
  // good ones: each row runs in its own savepoint.
  await runTransaction(async (client) => {
    const execute = (sqlText, params) => client.query(sqlText, params);

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index] || {};
      const rowNumber = index + 2;
      const employeeId = text(row.employee_id);

      await execute("SAVEPOINT import_row");
      try {
        const key = employeeId.toLowerCase();
        if (!key) throw badRequest("INVALID_EMPLOYEE_ID", "employee_id is required");
        if (seen.has(key)) throw badRequest("DUPLICATE_EMPLOYEE_ID", "employee_id appears more than once in the file");
        seen.add(key);

        const name = text(row.name);
        const email = text(row.email);
        const cards = cardPayload(row);
        const existingRow = existing.get(key) || null;
        const requestedRole = text(row.role).toLowerCase();
        const roleId = requestedRole ? roles.get(requestedRole) : existingRow?.role_id || roles.get("user");
        if (!roleId) throw badRequest("INVALID_ROLE", `Unknown role: ${row.role}`);

        if (existingRow) {
          if (mode === "skip") {
            result.skipped += 1;
          } else {
            const adminRoleId = roles.get("admin");
            if (existingRow.role_id === adminRoleId && roleId !== adminRoleId) {
              await refuseLastAdminDemotion(execute, adminRoleId);
            }
            if (mode === "overwrite") {
              if (!name || !email) throw badRequest("INVALID_USER", "name and email are required");
              // A missing floor column means "leave the current floor alone";
              // an empty cell in an existing floor column means "clear the floor".
              const floor = Object.hasOwn(row, "floor") ? text(row.floor) : undefined;
              await editUser(
                existingRow._id,
                {
                  name,
                  email,
                  employee_id: employeeId,
                  roleId,
                  ...(floor !== undefined ? { floor } : {}),
                },
                principal,
                { execute },
              );
              await syncOverwriteCards(existingRow._id, row, principal, execute);
            } else {
              const rawFloor = text(row.floor);
              await editUser(
                existingRow._id,
                {
                  ...(name ? { name } : {}),
                  ...(email ? { email } : {}),
                  ...(requestedRole ? { roleId } : {}),
                  ...(rawFloor ? { floor: rawFloor } : {}),
                  ...cards,
                },
                principal,
                { execute },
              );
            }
            result.updated += 1;
          }
        } else {
          if (!name || !email) throw badRequest("INVALID_USER", "name and email are required");
          const floor = Object.hasOwn(row, "floor") ? text(row.floor) : undefined;
          await createUser(
            {
              name,
              email,
              employee_id: employeeId,
              roleId,
              ...(floor !== undefined ? { floor } : {}),
              password: DEFAULT_PASSWORD,
              must_change_password: true,
              ...cards,
            },
            principal,
            { execute },
          );
          result.created += 1;
        }
        await execute("RELEASE SAVEPOINT import_row");
      } catch (error) {
        await execute("ROLLBACK TO SAVEPOINT import_row");
        result.failed += 1;
        result.errors.push({
          row: rowNumber,
          employee_id: employeeId,
          code: error.code || "IMPORT_ROW_FAILED",
          message: error.message || "Import failed",
        });
      }
    }
  });

  return result;
};
