import bcrypt from "bcrypt";
import { withTransaction } from "../../db/pool.js";
import { badRequest, conflict, forbidden, HttpError, notFound } from "../../lib/http-error.js";
import {
  deleteUserCardRow,
  findAccountById,
  findAccountWithPassword,
  findRoleNameById,
  findUserCard,
  isProtectedAccount,
  insertAccount,
  insertUserCard,
  listEmployeeDirectory,
  listEmployees,
  listUserCards,
  searchEmployeeDirectory,
  setMasterCard,
  setUserCardActive,
  setUserCardLost,
  softDeleteAccount,
  updateAccount,
  updatePassword,
  updateUserCardNumber,
} from "../accounts/account.repository.js";
import { normalizedEmail, normalizedUsername, validatedPassword } from "../accounts/identity.validation.js";
import { revokeRoomKioskDevices } from "../kiosk/kiosk.repository.js";
import { findActivePrincipalById } from "../auth/auth.repository.js";
import { publicPrincipal, signPrincipalToken } from "../auth/auth.service.js";
import { isAdminRole, isSuperAdminRole } from "../../lib/roles.js";
import { effectiveFloors } from "../../lib/floors.js";
import { writeAudit } from "../audit/audit.repository.js";
import { roleAllowsMenu } from "../access/menu-access.repository.js";

// UUID format; enough to reject arbitrary values before touching the DB,
// because a PostgreSQL uuid column throws 22P02 (HTTP 500) when the value gets through.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Employee IDs follow the HR code, which may contain dots (BioTime emp_code
// examples: "001-01.25"). Letters, digits, dot, dash, and underscore are
// allowed; whitespace and other punctuation are rejected. The database index
// compares lower(btrim(employee_id)), which makes the uniqueness check
// case-insensitive without changing the stored text.
const EMPLOYEE_ID_PATTERN = /^[A-Za-z0-9._-]{1,40}$/;

// A user keeps a current badge and one spare. Lost cards stay in the table as
// history but no longer count towards this limit.
export const ACTIVE_CARD_LIMIT = 2;

const MAX_FLOORS = 20;
const MAX_FLOOR_LENGTH = 40;

const normalizedFloorList = (value) => {
  if (!Array.isArray(value)) return [];
  const floors = [...new Set(value.map((floor) => String(floor ?? "").trim()).filter(Boolean))];
  if (floors.length > MAX_FLOORS) throw badRequest("INVALID_FLOOR", `A user can cover at most ${MAX_FLOORS} floors`);
  if (floors.some((floor) => floor.length > MAX_FLOOR_LENGTH)) {
    throw badRequest("INVALID_FLOOR", `A floor name can be at most ${MAX_FLOOR_LENGTH} characters`);
  }
  return floors;
};

const PRIVILEGED_USER_FIELDS = [
  "employee_id",
  "employeeId",
  "must_change_password",
  "mustChangePassword",
  "roleId",
  "role_id",
  "floor",
  "floors",
  "card_number",
  "master_card",
  "capacity",
  "building",
  "feature",
];

const cleanIdentity = (body = {}) => {
  const values = {
    name: body.name == null ? undefined : String(body.name).trim(),
    email: normalizedEmail(body.email, { required: body.email != null }),
  };
  if (Object.hasOwn(body, "username")) values.username = normalizedUsername(body.username);
  return values;
};

const assertCanModifyTargetAccount = async (target, principal, execute) => {
  const targetRole = target?.role_id ? await findRoleNameById(target.role_id, execute) : null;
  if (isSuperAdminRole(targetRole) && !isSuperAdminRole(principal?.role)) {
    throw forbidden("Only a super administrator may modify a super administrator");
  }
  if (isAdminRole(targetRole) && !isAdminRole(principal?.role)) {
    throw forbidden("Only an administrator may modify an administrator");
  }
};

export const normalizedEmployeeId = (value, { required = false } = {}) => {
  const employeeId = String(value ?? "").trim();
  if (!employeeId) {
    if (required) throw badRequest("INVALID_EMPLOYEE_ID", "Employee ID is required");
    return null;
  }
  if (!EMPLOYEE_ID_PATTERN.test(employeeId)) {
    throw badRequest("INVALID_EMPLOYEE_ID", "Employee ID must be 1-40 letters, numbers, dots, dashes, or underscores");
  }
  return employeeId;
};

// A 23505 on the employee_id index is a different field error than a duplicate
// email or username, so the CMS can highlight the right input.
export const identityConflictCode = (error) => {
  if (error?.code !== "23505") return null;
  const constraint = String(error.constraint || "").toLowerCase();
  return constraint.includes("employee_id") ? "EMPLOYEE_ID_EXISTS" : "IDENTITY_EXISTS";
};

const mapIdentityError = (error) => {
  const code = identityConflictCode(error);
  if (!code) throw error;
  const message = code === "EMPLOYEE_ID_EXISTS" ? "Employee ID already exists" : "Email or username already exists";
  throw new HttpError(409, code, message);
};

const normalizedCardNumber = (value) => {
  const cardNumber = String(value ?? "").trim();
  if (!cardNumber) throw badRequest("INVALID_CARD", "Card number is required");
  return cardNumber;
};

const mapCardError = (error) => {
  if (error?.code === "23505") throw conflict("CARD_EXISTS", "Card number is already registered");
  throw error;
};

const auditUserValues = (user) => ({
  role_id: user?.role_id || null,
  floor: user?.floor || null,
  floors: user?.floors || [],
  employee_id: user?.employee_id || null,
  must_change_password: user?.must_change_password === true,
});

const changedAuditValues = (before, after) => {
  const oldValues = auditUserValues(before);
  const newValues = auditUserValues(after);
  const oldChanged = {};
  const newChanged = {};
  for (const key of Object.keys(oldValues)) {
    if (JSON.stringify(oldValues[key]) !== JSON.stringify(newValues[key])) {
      oldChanged[key] = oldValues[key];
      newChanged[key] = newValues[key];
    }
  }
  return Object.keys(newChanged).length ? { oldValues: oldChanged, newValues: newChanged } : null;
};

export const activeCardCount = (cards) => cards.filter((card) => card.status === "active").length;

export const activeCardLimitReached = (cards) => activeCardCount(cards) >= ACTIVE_CARD_LIMIT;

// Cards are global: one physical card cannot belong to two employees. The limit
// only counts active cards, so replacing a reported-lost card always fits.
export const addUserCard = async (userId, cardNumber, { execute, principal } = {}) => {
  if (!UUID_PATTERN.test(String(userId))) throw notFound("User not found");
  const normalized = normalizedCardNumber(cardNumber);
  if (!execute) {
    return withTransaction((client) =>
      addUserCard(userId, normalized, {
        principal,
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  const user = await findAccountById(userId, "employee", execute);
  if (!user) throw notFound("User not found");
  await assertCanModifyTargetAccount(user, principal, execute);
  // Serialise card-slot decisions for one user. Without this, two concurrent
  // "add card" requests both read one active card and both insert.
  await execute("SELECT pg_advisory_xact_lock(hashtext($1))", [`user-cards:${userId}`]);
  const cards = await listUserCards(userId, execute);
  if (activeCardLimitReached(cards)) {
    throw conflict("CARD_LIMIT", `A user can hold at most ${ACTIVE_CARD_LIMIT} active cards`);
  }
  try {
    const card = await insertUserCard({ userId, cardNumber: normalized }, execute);
    await writeAudit(
      {
        principal,
        action: "user.card.add",
        entityType: "user",
        entityId: userId,
        newValues: { card_id: card.id, card: normalized },
      },
      execute,
    );
    return card;
  } catch (error) {
    mapCardError(error);
  }
};

// A lost card is kept as a record, never deleted. The door master list is
// revoked at the same time so the physical card stops working immediately.
export const markUserCardLost = async (userId, cardId, principal, { execute } = {}) => {
  if (!UUID_PATTERN.test(String(userId)) || !UUID_PATTERN.test(String(cardId))) {
    throw notFound("Card not found");
  }
  if (!execute) {
    return withTransaction((client) =>
      markUserCardLost(userId, cardId, principal, {
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  const user = await findAccountById(userId, "employee", execute);
  if (!user) throw notFound("User not found");
  await assertCanModifyTargetAccount(user, principal, execute);
  const existing = await findUserCard(userId, cardId, execute);
  if (!existing) throw notFound("Card not found");
  if (existing.status !== "active") throw conflict("CARD_ALREADY_LOST", "The card is already marked as lost");
  const lost = await setUserCardLost(cardId, execute);
  if (!lost) throw conflict("CARD_ALREADY_LOST", "The card is already marked as lost");
  await setMasterCard(lost.card_number, false, principal?._id, execute);
  await writeAudit(
    {
      principal,
      action: "user.card.status",
      entityType: "user",
      entityId: userId,
      oldValues: { card_id: cardId, status: "active", card: lost.card_number },
      newValues: { card_id: cardId, status: "lost", card: lost.card_number },
    },
    execute,
  );
  return lost;
};

// A found card can be switched back on, but only while the user still has a
// free slot. This is deliberately a separate transition from adding a card so
// the audit trail (lost_at) stays on the same row.
export const reactivateUserCard = async (userId, cardId, principal, { execute } = {}) => {
  if (!UUID_PATTERN.test(String(userId)) || !UUID_PATTERN.test(String(cardId))) {
    throw notFound("Card not found");
  }
  if (!execute) {
    return withTransaction((client) =>
      reactivateUserCard(userId, cardId, principal, {
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  await execute("SELECT pg_advisory_xact_lock(hashtext($1))", [`user-cards:${userId}`]);
  const user = await findAccountById(userId, "employee", execute);
  if (!user) throw notFound("User not found");
  await assertCanModifyTargetAccount(user, principal, execute);
  const existing = await findUserCard(userId, cardId, execute);
  if (!existing) throw notFound("Card not found");
  if (existing.status === "active") {
    throw conflict("CARD_ALREADY_ACTIVE", "The card is already active");
  }
  const cards = await listUserCards(userId, execute);
  if (activeCardLimitReached(cards)) {
    throw conflict("CARD_LIMIT", `A user can hold at most ${ACTIVE_CARD_LIMIT} active cards`);
  }
  const active = await setUserCardActive(cardId, execute);
  if (!active) throw conflict("CARD_ALREADY_ACTIVE", "The card is already active");
  await writeAudit(
    {
      principal,
      action: "user.card.status",
      entityType: "user",
      entityId: userId,
      oldValues: { card_id: cardId, status: "lost", card: active.card_number },
      newValues: { card_id: cardId, status: "active", card: active.card_number },
    },
    execute,
  );
  return active;
};

// Replaces a card's number in place (e.g., typo fix or physical card swap)
// and revokes any master flag tied to the previous number.
export const replaceUserCard = async (userId, cardId, cardNumber, principal, { execute } = {}) => {
  if (!UUID_PATTERN.test(String(userId)) || !UUID_PATTERN.test(String(cardId))) {
    throw notFound("Card not found");
  }
  const normalized = normalizedCardNumber(cardNumber);
  if (!execute) {
    return withTransaction((client) =>
      replaceUserCard(userId, cardId, normalized, principal, {
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  const user = await findAccountById(userId, "employee", execute);
  if (!user) throw notFound("User not found");
  await assertCanModifyTargetAccount(user, principal, execute);
  const existing = await findUserCard(userId, cardId, execute);
  if (!existing) throw notFound("Card not found");
  if (existing.card_number.trim() === normalized) return existing;
  try {
    const updated = await updateUserCardNumber(userId, cardId, normalized, execute);
    if (!updated) throw notFound("Card not found");
    if (existing.card_number.trim().toLowerCase() !== normalized.toLowerCase()) {
      await setMasterCard(existing.card_number, false, principal?._id, execute);
    }
    await writeAudit(
      {
        principal,
        action: "user.card.replace",
        entityType: "user",
        entityId: userId,
        oldValues: { card_id: cardId, card: existing.card_number },
        newValues: { card_id: cardId, card: updated.card_number },
      },
      execute,
    );
    return updated;
  } catch (error) {
    mapCardError(error);
  }
};

// Permanently removes a user card (e.g., mistyped entry) and revokes its
// door master access if present.
export const deleteUserCard = async (userId, cardId, principal, { execute } = {}) => {
  if (!UUID_PATTERN.test(String(userId)) || !UUID_PATTERN.test(String(cardId))) {
    throw notFound("Card not found");
  }
  if (!execute) {
    return withTransaction((client) =>
      deleteUserCard(userId, cardId, principal, {
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  const user = await findAccountById(userId, "employee", execute);
  if (!user) throw notFound("User not found");
  await assertCanModifyTargetAccount(user, principal, execute);
  const deleted = await deleteUserCardRow(userId, cardId, execute);
  if (!deleted) throw notFound("Card not found");
  await setMasterCard(deleted.card_number, false, principal?._id, execute);
  await writeAudit(
    {
      principal,
      action: "user.card.delete",
      entityType: "user",
      entityId: userId,
      oldValues: { card_id: cardId, status: deleted.status, card: deleted.card_number },
    },
    execute,
  );
  return { deleted: true, id: deleted.id };
};

// employee_id is HR data for the admin list. The account owner still sees their
// own cards, because those are their door and kiosk credentials.
export const visibleAccount = (user, _principal, { manageUsers = false } = {}) => {
  if (manageUsers) return user;
  const { employee_id: _employeeId, ...rest } = user;
  return rest;
};

// A one-character query would match most of the company, so the directory
// search starts at two characters. Shorter input is an error instead of an
// empty list, otherwise a client cannot tell "no match" from "type more".
const DIRECTORY_QUERY_MIN_LENGTH = 2;
const DIRECTORY_SEARCH_LIMIT = 20;

// The directory projection is a whitelist: a column added to the table later
// stays private by default.
export const directoryEmployee = ({ _id, name, email, type }) => ({ _id, name, email, type });

const normalizedDirectorySearch = (value) => {
  const term = String(value ?? "").trim();
  if (!term) return "";
  if (term.length < DIRECTORY_QUERY_MIN_LENGTH) {
    throw badRequest("INVALID_QUERY", `Search needs at least ${DIRECTORY_QUERY_MIN_LENGTH} characters`);
  }
  return term;
};

// Which part of the employee directory a non-admin may read. Admins never reach
// this planner, they keep the full management list.
export const directoryScope = (principal, query = {}) => {
  const term = normalizedDirectorySearch(query.q);
  if (term) return { scope: "search", term, limit: DIRECTORY_SEARCH_LIMIT };

  const floors = effectiveFloors(principal);
  if (!floors.length) return { scope: "none" };

  // The "all" floor group is company-wide, so it lists the whole directory.
  return { scope: "floor", floors: floors.includes("all") ? null : floors };
};

export const getUsers = async (principal, query = {}, { manageUsers = false } = {}) => {
  // A search term always narrows the result, even for accounts that can manage
  // users. The on-behalf and attendee pickers call this endpoint with q and
  // must not receive the whole employee list.
  const searchTerm = normalizedDirectorySearch(query.q);
  if (searchTerm) {
    const matches = await searchEmployeeDirectory({
      term: searchTerm,
      limit: DIRECTORY_SEARCH_LIMIT,
    });
    return matches.map(directoryEmployee);
  }

  // The users menu keeps the complete list, including employee ID, cards,
  // floor, and the master-card flag; without q nothing is narrowed.
  if (manageUsers) return listEmployees();

  const { scope, floors } = directoryScope(principal, {});
  if (scope === "none") return [];
  const colleagues = await listEmployeeDirectory(floors);
  return colleagues.map(directoryEmployee);
};

export const getUser = async (id, principal, { manageUsers = false } = {}) => {
  const user = await findAccountById(id, "employee");
  if (!user) throw notFound("User not found");
  return visibleAccount(user, principal, { manageUsers });
};

// Collects distinct non-empty card numbers from card_number and card_number_2
// so profile creation and CSV import can register up to two cards together.
const bodyCardNumbers = (body) => {
  const seen = new Set();
  const cards = [];
  for (const raw of [body?.card_number, body?.card_number_2]) {
    const value = String(raw ?? "").trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push(value);
  }
  return cards;
};

const hasCardNumber = (cards, cardNumber) =>
  cards.some((card) => card.card_number.trim().toLowerCase() === cardNumber.toLowerCase());

const assertAssignableRole = async (roleId, principal, execute = undefined) => {
  if (!UUID_PATTERN.test(String(roleId))) throw badRequest("INVALID_USER", "Role must be a valid role identifier");
  const roleName = await findRoleNameById(roleId, execute);
  if (!roleName) throw badRequest("INVALID_USER", "Role must be a valid role identifier");
  if (roleName === "super_admin" && !isSuperAdminRole(principal?.role)) {
    throw forbidden("Only a super administrator may assign the super administrator role");
  }
  if (roleName === "admin" && !isAdminRole(principal?.role)) {
    throw forbidden("Only an administrator may assign the administrator role");
  }
  return roleName;
};

export const createUser = async (body, principal, { execute: providedExecute } = {}) => {
  const values = cleanIdentity(body);
  if (!values.name || !values.email || !body.password || !body.roleId)
    throw badRequest("INVALID_USER", "Name, email, password, and role are required");
  await assertAssignableRole(body.roleId, principal);
  if (Object.hasOwn(body, "must_change_password") && typeof body.must_change_password !== "boolean") {
    throw badRequest("INVALID_USER", "must_change_password must be a boolean");
  }
  const employeeId = normalizedEmployeeId(body.employee_id, { required: true });
  const cardNumbers = bodyCardNumbers(body);
  const floors = normalizedFloorList(body.floors ?? (body.floor ? [body.floor] : []));
  const floor = floors.includes("all") ? "all" : floors[0] || null;
  const passwordHash = await bcrypt.hash(validatedPassword(body.password), 12);
  try {
    // Callers that already hold a transaction (the CSV import) pass their
    // execute so the row is written in the same unit of work.
    const run = providedExecute
      ? (callback) => callback(providedExecute)
      : (callback) => withTransaction((client) => callback((text, params) => client.query(text, params)));
    const created = await run(async (execute) => {
      const user = await insertAccount(
        {
          ...values,
          employeeId,
          roleId: body.roleId,
          floor,
          floors,
          type: "employee",
          password: passwordHash,
          mustChangePassword: body.must_change_password === true,
        },
        execute,
      );
      for (const cardNumber of cardNumbers) {
        await addUserCard(user._id, cardNumber, { execute, principal });
      }
      if (cardNumbers[0] && body.master_card === true) {
        await setMasterCard(cardNumbers[0], true, principal?._id, execute);
      }
      const fullUser = await findAccountById(user._id, "employee", execute);
      await writeAudit(
        {
          principal,
          action: "user.create",
          entityType: "user",
          entityId: user._id,
          newValues: { ...auditUserValues(fullUser), ...(cardNumbers.length ? { card: cardNumbers.join(", ") } : {}) },
        },
        execute,
      );
      return fullUser;
    });
    return created;
  } catch (error) {
    mapIdentityError(error);
  }
};

export const editUser = async (id, body, principal, { execute } = {}) => {
  if (!UUID_PATTERN.test(String(id))) throw notFound("User not found");
  if (!execute) {
    return withTransaction((client) =>
      editUser(id, body, principal, {
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  const safeBody = body || {};
  const values = cleanIdentity(safeBody);
  const isAdmin = isAdminRole(principal?.role);
  const target = await findAccountById(id, "employee", execute);
  if (!target) throw notFound("User not found");
  await assertCanModifyTargetAccount(target, principal, execute);
  if (!isAdmin) {
    // Only admins may change the role, employee ID, floor, cards, room fields,
    // or the forced-password-change flag (in either snake_case or camelCase).
    for (const field of PRIVILEGED_USER_FIELDS) {
      delete values[field];
    }
  } else {
    if (safeBody.roleId !== undefined) {
      values.roleId = safeBody.roleId;
      await assertAssignableRole(values.roleId, principal, execute);
      if (await isProtectedAccount(id, execute)) {
        const current = await findAccountById(id, "employee", execute);
        if (String(current?.role_id) !== String(values.roleId)) {
          throw forbidden("The setup account role cannot be changed");
        }
      }
    }
    if (Object.hasOwn(safeBody, "must_change_password")) {
      if (typeof safeBody.must_change_password !== "boolean") {
        throw badRequest("INVALID_USER", "must_change_password must be a boolean");
      }
      values.mustChangePassword = safeBody.must_change_password;
    }
    // Supplying the field means the admin wants to change it; clearing an
    // employee ID is not offered because new accounts always have one.
    if (Object.hasOwn(safeBody, "employee_id")) {
      values.employeeId = normalizedEmployeeId(safeBody.employee_id, { required: true });
    }
    if (Object.hasOwn(safeBody, "floors")) {
      values.floors = normalizedFloorList(safeBody.floors);
      values.floor = values.floors.includes("all") ? "all" : values.floors[0] || "";
    } else if (Object.hasOwn(safeBody, "floor")) {
      const floor = safeBody.floor ? String(safeBody.floor).trim() : "";
      values.floor = floor;
      values.floors = floor ? [floor] : [];
    }
  }
  const cardNumbers = isAdmin ? bodyCardNumbers(safeBody) : [];
  const primaryCard = cardNumbers[0] || "";
  const before = target;
  const addedCards = [];
  try {
    const user = await updateAccount(id, values, "employee", execute);
    if (!user || user.type !== "employee") throw notFound("User not found");
    // Existing cards are never removed by a profile update. New numbers are
    // registered as additional cards; a number the user already holds is a no-op so
    // resubmitting the old form does not fail.
    if (cardNumbers.length) {
      const cards = await listUserCards(id, execute);
      for (const cardNumber of cardNumbers) {
        if (!hasCardNumber(cards, cardNumber)) {
          const added = await addUserCard(id, cardNumber, { execute, principal });
          cards.push(added);
          addedCards.push(cardNumber);
        }
      }
      if (primaryCard && body.master_card === true) {
        // A lost card must not be put back on the door master list by editing
        // the profile. Only an active card of this user may be a master card.
        const activeCard = (await listUserCards(id, execute)).find(
          (card) => card.status === "active" && card.card_number.trim().toLowerCase() === primaryCard.toLowerCase(),
        );
        if (!activeCard) {
          throw badRequest("INVALID_CARD", "Only an active card can be marked as a master card");
        }
      }
      if (primaryCard && body.master_card !== undefined) {
        await setMasterCard(primaryCard, body.master_card === true, principal._id, execute);
      }
    }
    const after = await findAccountById(id, "employee", execute);
    const changed = changedAuditValues(before, after);
    if (changed) {
      await writeAudit(
        {
          principal,
          action: "user.update",
          entityType: "user",
          entityId: id,
          oldValues: changed.oldValues,
          newValues: changed.newValues,
        },
        execute,
      );
    }
    for (const addedCard of addedCards) {
      await writeAudit(
        {
          principal,
          action: "user.card.add",
          entityType: "user",
          entityId: id,
          newValues: { card: addedCard },
        },
        execute,
      );
    }
    if (isAdmin && primaryCard && safeBody.master_card !== undefined) {
      await writeAudit(
        {
          principal,
          action: "user.card.master",
          entityType: "user",
          entityId: id,
          newValues: { card: primaryCard, enabled: safeBody.master_card === true },
        },
        execute,
      );
    }
    return visibleAccount(after, principal);
  } catch (error) {
    mapIdentityError(error);
  }
};

export const changeUserPassword = async (body, principal) => {
  const targetId = body.userId || principal._id;
  const changingOwnPassword = String(targetId) === String(principal._id);
  if (!isAdminRole(principal.role) && !changingOwnPassword) throw forbidden();
  if (body.newPassword !== body.newPasswordConfirmation)
    throw badRequest("INVALID_PASSWORD", "New password confirmation must match");
  const newPassword = validatedPassword(body.newPassword);
  const account = await findAccountWithPassword(targetId);
  if (!account || account.is_deleted) throw notFound("Account not found");

  if (!changingOwnPassword) {
    if (!isSuperAdminRole(principal.role) && !(await roleAllowsMenu(principal.role, "users"))) {
      throw forbidden("Users menu access required to reset another password");
    }
    if (account.role === "super_admin" && !isSuperAdminRole(principal.role)) {
      throw forbidden("Only a super administrator may reset the super administrator password");
    }
  }

  if (changingOwnPassword) {
    const valid =
      body.oldPassword && account.password && (await bcrypt.compare(String(body.oldPassword), account.password));
    if (!valid) throw badRequest("INVALID_PASSWORD", "Current password is incorrect");
  }
  const passwordHash = await bcrypt.hash(newPassword, 12);
  const revokedDevices = await withTransaction(async (client) => {
    const execute = (text, values) => client.query(text, values);
    // An admin reset creates a known password, so the owner must replace it.
    // Changing your own password clears the flag.
    await updatePassword(targetId, passwordHash, execute, !changingOwnPassword);
    if (!changingOwnPassword) {
      await writeAudit(
        {
          principal,
          action: "user.password.reset",
          entityType: "user",
          entityId: targetId,
          newValues: { target: account.name, must_change_password: true },
        },
        execute,
      );
    }
    return account.type === "room" ? revokeRoomKioskDevices(targetId, principal._id, execute) : [];
  });
  // A self-change invalidates the old JWT, so hand the caller a replacement.
  // An admin reset leaves the target user to sign in with the temporary password.
  if (!changingOwnPassword) return { revokedDevices, token: null, user: null };
  const updated = await findActivePrincipalById(targetId);
  return {
    revokedDevices,
    token: updated ? signPrincipalToken(updated) : null,
    user: updated ? publicPrincipal(updated) : null,
  };
};

export const deleteUser = async (id, principal, { execute } = {}) => {
  if (!UUID_PATTERN.test(String(id))) throw notFound("User not found");
  if (!execute) {
    return withTransaction((client) =>
      deleteUser(id, principal, {
        execute: (text, values) => client.query(text, values),
      }),
    );
  }
  if (await isProtectedAccount(id, execute)) {
    throw new HttpError(403, "PROTECTED_ACCOUNT", "The setup admin cannot be deleted");
  }
  if (!isAdminRole(principal?.role)) throw forbidden("Only an admin may delete a user");
  if (String(id) === String(principal?._id)) throw forbidden("You cannot delete your own account");
  const before = await findAccountById(id, "employee", execute);
  if (!before) throw notFound("User not found");
  const targetRole = before.role_id ? await findRoleNameById(before.role_id, execute) : null;
  if (targetRole === "super_admin" && !isSuperAdminRole(principal?.role)) {
    throw forbidden("Only a super administrator may delete a super administrator");
  }
  const cards = await listUserCards(id, execute);
  const user = await softDeleteAccount(id, "employee", execute);
  if (!user) throw notFound("User not found");
  // A deleted account must not keep a card that still opens the door, and the
  // unique card index must be freed so the physical card can be assigned to
  // someone else. The numbers stay in the audit entry below.
  for (const card of cards) {
    await setMasterCard(card.card_number, false, principal?._id, execute);
    await deleteUserCardRow(id, card.id, execute);
  }
  await writeAudit(
    {
      principal,
      action: "user.delete",
      entityType: "user",
      entityId: id,
      oldValues: {
        ...auditUserValues(before),
        cards: cards.map((card) => card.card_number),
      },
    },
    execute,
  );
  return user;
};
