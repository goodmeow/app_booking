import assert from "node:assert/strict";
import test from "node:test";
import { ROLE_IDS } from "../domain/roles.js";
import { formatUsersCsv } from "../domain/users/user-export-csv.js";
import { parseUserCsv } from "../domain/users/user-import-csv.js";
import { filterUsers } from "../management/users/user-filters.js";

test("filterUsers matches legacy card_number and cards array entries", () => {
  const users = [
    {
      _id: "u1",
      name: "Rina",
      email: "rina@example.test",
      employee_id: "EMP-001",
      card_number: "LEGACY-111",
    },
    {
      _id: "u2",
      name: "Budi",
      email: "budi@example.test",
      employee_id: "EMP-002",
      cards: [
        { card_number: "CARD-222", status: "lost" },
        { card_number: "CARD-333", status: "active" },
      ],
    },
  ];

  assert.deepEqual(
    filterUsers(users, { search: "legacy-111" }).map(({ _id }) => _id),
    ["u1"],
  );
  assert.deepEqual(
    filterUsers(users, { search: "card-333" }).map(({ _id }) => _id),
    ["u2"],
  );
  assert.deepEqual(
    filterUsers(users, { search: "CARD-222" }).map(({ _id }) => _id),
    ["u2"],
  );
});

test("formatUsersCsv produces RFC-4180 CSV compatible with parseUserCsv", () => {
  const users = [
    {
      employee_id: "EMP-001",
      name: 'Doe, "Jane"',
      email: "jane@example.test",
      role_id: ROLE_IDS.ADMIN,
      floors: ["1", "2"],
      cards: [
        { card_number: "CARD-001", status: "active" },
        { card_number: "CARD-001B", status: "active" },
      ],
    },
    {
      employee_id: "EMP-002",
      name: "Budi",
      email: "budi@example.test",
      role_id: ROLE_IDS.RECEPTIONIST,
      floor: "3",
      card_number: "CARD-002",
    },
    {
      employee_id: "EMP-003",
      name: "Sari",
      email: "sari@example.test",
      role_id: ROLE_IDS.USER,
      floors: [],
    },
  ];

  const csv = formatUsersCsv(users);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "employee_id,name,email,role,floor,card_number,card_number_2");
  assert.equal(lines[1], 'EMP-001,"Doe, ""Jane""",jane@example.test,admin,"1,2",CARD-001,CARD-001B');
  assert.equal(lines[2], "EMP-002,Budi,budi@example.test,receptionist,3,CARD-002,");
  assert.equal(lines[3], "EMP-003,Sari,sari@example.test,user,,,");

  const reparsed = parseUserCsv(csv);
  assert.equal(reparsed.length, 3);
  assert.equal(reparsed[0].employee_id, "EMP-001");
  assert.equal(reparsed[0].name, 'Doe, "Jane"');
  assert.equal(reparsed[0].role, "admin");
  assert.equal(reparsed[0].floor, "1,2");
  assert.equal(reparsed[0].card_number, "CARD-001");
  assert.equal(reparsed[0].card_number_2, "CARD-001B");
});
