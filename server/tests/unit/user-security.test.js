import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addUserCard,
  deleteUser,
  deleteUserCard,
  editUser,
  markUserCardLost,
  reactivateUserCard,
  replaceUserCard,
} from "../../features/users/user.service.js";

const USER_ID = "20000000-0000-4000-8000-000000000001";
const ADMIN_ID = "20000000-0000-4000-8000-000000000002";
const SUPER_ADMIN_ID = "20000000-0000-4000-8000-000000000003";
const CARD_ID = "30000000-0000-4000-8000-000000000001";
const ROLE_USER_ID = "40000000-0000-4000-8000-000000000001";
const ROLE_ADMIN_ID = "40000000-0000-4000-8000-000000000002";
const ROLE_SUPER_ADMIN_ID = "40000000-0000-4000-8000-000000000003";

const accountsById = new Map([
  [
    USER_ID,
    {
      _id: USER_ID,
      name: "Regular User",
      email: "user@example.com",
      username: "regular",
      role_id: ROLE_USER_ID,
      employee_id: "EMP-100",
      type: "employee",
      floor: "1",
      floors: ["1"],
      must_change_password: false,
    },
  ],
  [
    ADMIN_ID,
    {
      _id: ADMIN_ID,
      name: "Admin User",
      email: "admin@example.com",
      username: "admin",
      role_id: ROLE_ADMIN_ID,
      employee_id: "EMP-002",
      type: "employee",
      floor: "all",
      floors: ["all"],
      must_change_password: false,
    },
  ],
  [
    SUPER_ADMIN_ID,
    {
      _id: SUPER_ADMIN_ID,
      name: "Super Admin",
      email: "super@example.com",
      username: "superadmin",
      role_id: ROLE_SUPER_ADMIN_ID,
      employee_id: "EMP-001",
      type: "employee",
      floor: "all",
      floors: ["all"],
      must_change_password: false,
    },
  ],
]);

const rolesById = new Map([
  [ROLE_USER_ID, "user"],
  [ROLE_ADMIN_ID, "admin"],
  [ROLE_SUPER_ADMIN_ID, "super_admin"],
]);

const createMockExecute = ({ cardStatus = "lost" } = {}) => {
  const queries = [];
  const execute = async (text, values = []) => {
    queries.push({ text, values });

    if (text.includes("FROM tbl_users") && text.includes("u._id = $1")) {
      const account = accountsById.get(values[0]);
      return { rows: account ? [{ ...account }] : [] };
    }
    if (text.includes("FROM tbl_role")) {
      const roleName = rolesById.get(values[0]);
      return { rows: roleName ? [{ role_name: roleName }] : [] };
    }
    if (text.startsWith("UPDATE tbl_users")) {
      const account = accountsById.get(values[0]);
      return {
        rows: account
          ? [
              {
                ...account,
                name: values[1] ?? account.name,
                email: values[2] ?? account.email,
                username: values[3] ? values[4] : account.username,
              },
            ]
          : [],
      };
    }
    if (text.includes("FROM tbl_user_cards") && text.includes("WHERE _id = $1")) {
      return {
        rows: [
          {
            id: CARD_ID,
            card_number: "CARD-999",
            status: cardStatus,
            lost_at: cardStatus === "lost" ? "2026-01-01T00:00:00Z" : null,
          },
        ],
      };
    }
    if (text.includes("FROM tbl_user_cards") && text.includes("WHERE user_id = $1")) {
      return {
        rows: [{ id: CARD_ID, card_number: "CARD-999", status: cardStatus, lost_at: null }],
      };
    }
    if (text.startsWith("UPDATE tbl_user_cards") && text.includes("status = 'active'")) {
      return {
        rows: [{ id: CARD_ID, card_number: "CARD-999", status: "active", lost_at: null }],
      };
    }
    if (text.startsWith("UPDATE tbl_user_cards") && text.includes("status = 'lost'")) {
      return {
        rows: [{ id: CARD_ID, card_number: "CARD-999", status: "lost", lost_at: "2026-01-02T00:00:00Z" }],
      };
    }
    if (text.startsWith("INSERT INTO tbl_user_cards")) {
      return {
        rows: [{ id: CARD_ID, card_number: values[1], status: "active", lost_at: null }],
      };
    }
    if (text.startsWith("UPDATE tbl_user_cards") && text.includes("SET card_number")) {
      return {
        rows: [{ id: CARD_ID, card_number: values[2], status: cardStatus, lost_at: null }],
      };
    }
    if (text.startsWith("DELETE FROM tbl_user_cards")) {
      return {
        rows: [{ id: CARD_ID, card_number: "CARD-999", status: cardStatus, lost_at: null }],
      };
    }
    return { rows: [] };
  };
  return { execute, queries };
};

test("non-admin editUser strips both snake_case and camelCase privileged fields", async () => {
  const { execute, queries } = createMockExecute();
  const principal = { _id: USER_ID, role: "USER" };

  await editUser(
    USER_ID,
    {
      name: "Updated Name",
      email: "updated@example.com",
      username: "updated_user",
      employee_id: "HACK-1",
      employeeId: "HACK-2",
      must_change_password: true,
      mustChangePassword: true,
      roleId: ROLE_SUPER_ADMIN_ID,
      role_id: ROLE_SUPER_ADMIN_ID,
      floor: "all",
      floors: ["all"],
      card_number: "EVIL-CARD",
      master_card: true,
      capacity: "99",
      building: "HQ",
      feature: "VIP",
    },
    principal,
    { execute },
  );

  const updateQuery = queries.find((entry) => entry.text.startsWith("UPDATE tbl_users"));
  assert.ok(updateQuery, "expected UPDATE tbl_users query");
  const params = updateQuery.values;
  assert.equal(params[1], "Updated Name");
  assert.equal(params[2], "updated@example.com");
  assert.equal(params[3], true);
  assert.equal(params[4], "updated_user");
  // roleId
  assert.equal(params[5], null);
  // hasEmployeeId
  assert.equal(params[6], false);
  // hasFloor, hasFloors
  assert.equal(params[8], false);
  assert.equal(params[10], false);
  // hasCapacity, hasBuilding, hasFeature
  assert.equal(params[12], false);
  assert.equal(params[14], false);
  assert.equal(params[16], false);
  // hasMustChangePassword
  assert.equal(params[18], false);
  // No card or master_card mutations
  assert.equal(
    queries.some(
      (entry) =>
        !/^SELECT\b/i.test(entry.text.trim()) &&
        (entry.text.includes("tbl_user_cards") || entry.text.includes("tbl_card_masters")),
    ),
    false,
  );
});

test("non-admin editUser cannot modify ADMIN or SUPER_ADMIN accounts", async () => {
  const principal = { _id: USER_ID, role: "RECEPTIONIST" };

  for (const targetId of [ADMIN_ID, SUPER_ADMIN_ID]) {
    const { execute } = createMockExecute();
    await assert.rejects(
      () => editUser(targetId, { name: "Hijacked" }, principal, { execute }),
      (error) => error.status === 403 && error.code === "FORBIDDEN",
    );
  }
});

test("non-admin cannot mutate cards of ADMIN or SUPER_ADMIN accounts", async () => {
  const principal = { _id: USER_ID, role: "RECEPTIONIST" };

  for (const targetId of [ADMIN_ID, SUPER_ADMIN_ID]) {
    const addMock = createMockExecute();
    await assert.rejects(
      () => addUserCard(targetId, "NEW-CARD", { execute: addMock.execute, principal }),
      (error) => error.status === 403 && error.code === "FORBIDDEN",
    );

    const lostMock = createMockExecute({ cardStatus: "active" });
    await assert.rejects(
      () => markUserCardLost(targetId, CARD_ID, principal, { execute: lostMock.execute }),
      (error) => error.status === 403 && error.code === "FORBIDDEN",
    );

    const reactivateMock = createMockExecute({ cardStatus: "lost" });
    await assert.rejects(
      () => reactivateUserCard(targetId, CARD_ID, principal, { execute: reactivateMock.execute }),
      (error) => error.status === 403 && error.code === "FORBIDDEN",
    );

    const replaceMock = createMockExecute({ cardStatus: "active" });
    await assert.rejects(
      () => replaceUserCard(targetId, CARD_ID, "NEW-CARD", principal, { execute: replaceMock.execute }),
      (error) => error.status === 403 && error.code === "FORBIDDEN",
    );

    const deleteMock = createMockExecute({ cardStatus: "active" });
    await assert.rejects(
      () => deleteUserCard(targetId, CARD_ID, principal, { execute: deleteMock.execute }),
      (error) => error.status === 403 && error.code === "FORBIDDEN",
    );
  }
});

test("reactivateUserCard does not elevate a regular user card to tbl_card_masters", async () => {
  const { execute, queries } = createMockExecute({ cardStatus: "lost" });
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const card = await reactivateUserCard(USER_ID, CARD_ID, principal, { execute });
  assert.equal(card.status, "active");
  assert.equal(
    queries.some((entry) => !/^SELECT\b/i.test(entry.text.trim()) && entry.text.includes("tbl_card_masters")),
    false,
    "reactivateUserCard must not touch tbl_card_masters",
  );
});

test("replaceUserCard updates card number and revokes old master card", async () => {
  const { execute, queries } = createMockExecute({ cardStatus: "active" });
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const updated = await replaceUserCard(USER_ID, CARD_ID, "CARD-NEW", principal, { execute });
  assert.equal(updated.card_number, "CARD-NEW");
  assert.equal(
    queries.some((entry) => entry.text.includes("DELETE FROM tbl_card_masters")),
    true,
  );

  await assert.rejects(
    () => replaceUserCard(USER_ID, CARD_ID, "   ", principal, { execute }),
    (error) => error.status === 400 && error.code === "INVALID_CARD",
  );
});

test("deleteUserCard deletes the card row and revokes master card", async () => {
  const { execute, queries } = createMockExecute({ cardStatus: "active" });
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const result = await deleteUserCard(USER_ID, CARD_ID, principal, { execute });
  assert.deepEqual(result, { deleted: true, id: CARD_ID });
  assert.equal(
    queries.some((entry) => entry.text.startsWith("DELETE FROM tbl_user_cards")),
    true,
  );
  assert.equal(
    queries.some((entry) => entry.text.includes("DELETE FROM tbl_card_masters")),
    true,
  );

  await assert.rejects(
    () => replaceUserCard(USER_ID, CARD_ID, "   ", principal, { execute }),
    (error) => error.status === 400 && error.code === "INVALID_CARD",
  );
});

test("deleteUser frees the card numbers so the physical card can be reassigned", async () => {
  const { execute, queries } = createMockExecute({ cardStatus: "active" });
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  await deleteUser(USER_ID, principal, { execute });

  const cardDeletes = queries.filter(
    (entry) => entry.text.startsWith("DELETE FROM tbl_user_cards") && entry.text.includes("user_id = $2"),
  );
  assert.equal(cardDeletes.length, 1, "every card row of the deleted account must be removed");
  assert.deepEqual(cardDeletes[0].values, [CARD_ID, USER_ID]);

  const audit = queries.find((entry) => entry.text.includes("INSERT INTO tbl_audit_log"));
  assert.ok(audit, "user.delete must be audited");
  assert.match(String(audit.values[5]), /CARD-999/, "audit keeps the removed card numbers");
});
