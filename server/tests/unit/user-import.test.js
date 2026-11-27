import assert from "node:assert/strict";
import { test } from "node:test";
import { importUsers } from "../../features/users/user.import.service.js";

const ADMIN_ID = "20000000-0000-4000-8000-000000000001";
const USER_ID = "20000000-0000-4000-8000-000000000002";
const SECOND_ADMIN_ID = "20000000-0000-4000-8000-000000000003";
const CARD_ID = "30000000-0000-4000-8000-000000000001";

const ROLE_USER_ID = "40000000-0000-4000-8000-000000000001";
const ROLE_ADMIN_ID = "40000000-0000-4000-8000-000000000002";
const ROLE_RECEPTIONIST_ID = "40000000-0000-4000-8000-000000000003";

const rolesById = new Map([
  [ROLE_USER_ID, "user"],
  [ROLE_ADMIN_ID, "admin"],
  [ROLE_RECEPTIONIST_ID, "receptionist"],
]);

const createHarness = ({ initialAdmins = 2 } = {}) => {
  const queries = [];
  const accounts = new Map([
    [
      USER_ID,
      {
        _id: USER_ID,
        name: "Existing User",
        email: "existing@example.com",
        username: "existing",
        role_id: ROLE_USER_ID,
        employee_id: "EMP-100",
        type: "employee",
        floor: "3",
        floors: ["3"],
        must_change_password: false,
      },
    ],
    [
      ADMIN_ID,
      {
        _id: ADMIN_ID,
        name: "Primary Admin",
        email: "admin@example.com",
        username: "admin",
        role_id: ROLE_ADMIN_ID,
        employee_id: "EMP-001",
        type: "employee",
        floor: "all",
        floors: ["all"],
        must_change_password: false,
      },
    ],
  ]);
  const cardsByUser = new Map([[USER_ID, [{ id: CARD_ID, card_number: "OLD-CARD", status: "active", lost_at: null }]]]);

  const execute = async (sqlText, values = []) => {
    queries.push({ text: sqlText, values });

    if (sqlText.includes("FROM tbl_users") && sqlText.includes("u._id = $1")) {
      const account = accounts.get(values[0]);
      return { rows: account ? [{ ...account }] : [] };
    }
    if (sqlText.includes("FROM tbl_users") && sqlText.includes("FOR UPDATE")) {
      const rows = Array.from({ length: initialAdmins }, (_, index) => ({
        _id: index === 0 ? ADMIN_ID : SECOND_ADMIN_ID,
      }));
      return { rows };
    }
    if (sqlText.includes("FROM tbl_role")) {
      const roleName = rolesById.get(values[0]);
      return { rows: roleName ? [{ role_name: roleName }] : [] };
    }
    if (sqlText.startsWith("UPDATE tbl_users")) {
      const current = accounts.get(values[0]);
      const updated = {
        ...current,
        name: values[1] ?? current.name,
        email: values[2] ?? current.email,
        username: values[3] ? values[4] : current.username,
        role_id: values[5] ?? current.role_id,
        employee_id: values[6] ? values[7] : current.employee_id,
        floor: values[8] ? values[9] : current.floor,
        floors: values[10] ? values[11] : current.floors,
      };
      accounts.set(values[0], updated);
      return { rows: [updated] };
    }
    if (sqlText.includes("FROM tbl_user_cards") && sqlText.includes("WHERE user_id = $1")) {
      return { rows: cardsByUser.get(values[0]) || [] };
    }
    if (sqlText.startsWith("INSERT INTO tbl_user_cards")) {
      const list = cardsByUser.get(values[0]) || [];
      const card = { id: `card-${list.length + 1}`, card_number: values[1], status: "active", lost_at: null };
      cardsByUser.set(values[0], [...list, card]);
      return { rows: [card] };
    }
    if (sqlText.startsWith("DELETE FROM tbl_user_cards")) {
      const list = cardsByUser.get(values[1]) || [];
      const target = list.find((card) => card.id === values[0]) || null;
      cardsByUser.set(
        values[1],
        list.filter((card) => card.id !== values[0]),
      );
      return { rows: target ? [target] : [] };
    }
    return { rows: [] };
  };

  return {
    queries,
    accounts,
    cardsByUser,
    deps: {
      runTransaction: (callback) => callback({ query: execute }),
      loadRoles: async () =>
        new Map([
          ["user", ROLE_USER_ID],
          ["admin", ROLE_ADMIN_ID],
          ["receptionist", ROLE_RECEPTIONIST_ID],
        ]),
      loadExisting: async () =>
        new Map([
          ["emp-100", { _id: USER_ID, key: "emp-100", role_id: ROLE_USER_ID }],
          ["emp-001", { _id: ADMIN_ID, key: "emp-001", role_id: ROLE_ADMIN_ID }],
        ]),
    },
  };
};

test("importUsers update mode partially updates only non-empty fields and preserves existing floor/name/email", async () => {
  const { accounts, cardsByUser, queries, deps } = createHarness();
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const result = await importUsers(
    {
      mode: "update",
      rows: [
        {
          employee_id: "EMP-100",
          name: "",
          email: "",
          role: "",
          floor: "",
          card_number: "NEW-CARD",
        },
      ],
    },
    principal,
    deps,
  );

  assert.deepEqual(result, { created: 0, updated: 1, skipped: 0, failed: 0, errors: [] });
  const updated = accounts.get(USER_ID);
  assert.equal(updated.name, "Existing User");
  assert.equal(updated.email, "existing@example.com");
  assert.equal(updated.role_id, ROLE_USER_ID);
  assert.equal(updated.floor, "3");
  assert.deepEqual(updated.floors, ["3"]);

  const updateQuery = queries.find((entry) => entry.text.startsWith("UPDATE tbl_users"));
  assert.equal(updateQuery.values[8], false, "empty floor in update mode must not clear existing floor");
  assert.equal(updateQuery.values[10], false, "empty floor in update mode must not clear existing floors");

  const cards = cardsByUser.get(USER_ID).map((card) => card.card_number);
  assert.deepEqual(cards, ["OLD-CARD", "NEW-CARD"]);
});

test("importUsers update mode updates floor when non-empty and fails new row missing name/email", async () => {
  const { accounts, deps } = createHarness();
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const result = await importUsers(
    {
      mode: "update",
      rows: [
        { employee_id: "EMP-100", floor: "5", role: "receptionist" },
        { employee_id: "EMP-999", name: "", email: "" },
      ],
    },
    principal,
    deps,
  );

  assert.equal(result.created, 0);
  assert.equal(result.updated, 1);
  assert.equal(result.skipped, 0);
  assert.equal(result.failed, 1);
  assert.equal(result.errors[0].employee_id, "EMP-999");
  assert.equal(result.errors[0].code, "INVALID_USER");

  const updated = accounts.get(USER_ID);
  assert.equal(updated.floor, "5");
  assert.deepEqual(updated.floors, ["5"]);
  assert.equal(updated.role_id, ROLE_RECEPTIONIST_ID);
});

test("importUsers update mode still blocks demoting the last active admin", async () => {
  const { deps } = createHarness({ initialAdmins: 1 });
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const result = await importUsers(
    {
      mode: "update",
      rows: [{ employee_id: "EMP-001", role: "user" }],
    },
    principal,
    deps,
  );

  assert.equal(result.updated, 0);
  assert.equal(result.failed, 1);
  assert.equal(result.errors[0].code, "LAST_ADMIN");
});

test("importUsers supports card_number and card_number_2 and enforces the two-card limit", async () => {
  const { cardsByUser, deps } = createHarness();
  const principal = { _id: ADMIN_ID, role: "ADMIN" };

  const first = await importUsers(
    {
      mode: "update",
      rows: [{ employee_id: "EMP-100", card_number: "OLD-CARD", card_number_2: "SECOND-CARD" }],
    },
    principal,
    deps,
  );
  assert.deepEqual(first, { created: 0, updated: 1, skipped: 0, failed: 0, errors: [] });
  assert.deepEqual(
    cardsByUser.get(USER_ID).map((card) => card.card_number),
    ["OLD-CARD", "SECOND-CARD"],
  );

  const third = await importUsers(
    {
      mode: "update",
      rows: [{ employee_id: "EMP-100", card_number_2: "THIRD-CARD" }],
    },
    principal,
    deps,
  );
  assert.equal(third.updated, 0);
  assert.equal(third.failed, 1);
  assert.equal(third.errors[0].code, "CARD_LIMIT");
});

test("importUsers overwrite mode replaces existing cards when card columns are present", async () => {
  const { cardsByUser, deps } = createHarness();
  const principal = { _id: ADMIN_ID, role: "ADMIN" };
  cardsByUser.set(USER_ID, [
    { id: "card-1", card_number: "OLD-1", status: "active", lost_at: null },
    { id: "card-2", card_number: "OLD-2", status: "active", lost_at: null },
  ]);

  const replaced = await importUsers(
    {
      mode: "overwrite",
      rows: [
        {
          employee_id: "EMP-100",
          name: "Existing User",
          email: "existing@example.com",
          role: "user",
          floor: "3",
          card_number: "NEW-1",
          card_number_2: "NEW-2",
        },
      ],
    },
    principal,
    deps,
  );
  assert.deepEqual(replaced, { created: 0, updated: 1, skipped: 0, failed: 0, errors: [] });
  assert.deepEqual(
    cardsByUser.get(USER_ID).map((card) => card.card_number),
    ["NEW-1", "NEW-2"],
  );

  const cleared = await importUsers(
    {
      mode: "overwrite",
      rows: [
        {
          employee_id: "EMP-100",
          name: "Existing User",
          email: "existing@example.com",
          role: "user",
          floor: "3",
          card_number: "",
          card_number_2: "",
        },
      ],
    },
    principal,
    deps,
  );
  assert.deepEqual(cleared, { created: 0, updated: 1, skipped: 0, failed: 0, errors: [] });
  assert.deepEqual(cardsByUser.get(USER_ID), []);

  cardsByUser.set(USER_ID, [{ id: "card-lost", card_number: "LOST-1", status: "lost", lost_at: "2026-01-01T00:00:00Z" }]);
  const untouched = await importUsers(
    {
      mode: "overwrite",
      rows: [{ employee_id: "EMP-100", name: "Existing User", email: "existing@example.com", role: "user", floor: "3" }],
    },
    principal,
    deps,
  );
  assert.deepEqual(untouched, { created: 0, updated: 1, skipped: 0, failed: 0, errors: [] });
  assert.equal(cardsByUser.get(USER_ID)[0].status, "lost");
});
