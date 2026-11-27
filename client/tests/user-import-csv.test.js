import assert from "node:assert/strict";
import test from "node:test";
import { parseUserCsv } from "../domain/users/user-import-csv.js";

test("parses quoted CSV fields and normalizes headers", () => {
  const rows = parseUserCsv(
    "\uFEFFemployee_id,Name,email,role,floor,card_number\r\n" +
      'EMP-001,"Doe, Jane",jane@example.test,user,3,"123,456"\r\n',
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].employee_id, "EMP-001");
  assert.equal(rows[0].name, "Doe, Jane");
  assert.equal(rows[0].email, "jane@example.test");
  assert.equal(rows[0].card_number, "123,456");
  assert.equal(rows[0].__line, 2);
});

test("requires employee_id, name, and email columns in skip and overwrite modes", () => {
  assert.throws(() => parseUserCsv("name,email\nA,a@example.test"), /Missing columns: employee_id/);
  assert.throws(() => parseUserCsv("employee_id,name\nEMP-1,A", { mode: "overwrite" }), /Missing columns: email/);
  assert.throws(() => parseUserCsv(""), /CSV is empty/);
});

test("requires only employee_id in update mode and maps card_number_2 aliases", () => {
  const rows = parseUserCsv("employee_id,floor,card_number,card2\nEMP-001,2,998877,112233\n", { mode: "update" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].employee_id, "EMP-001");
  assert.equal(rows[0].floor, "2");
  assert.equal(rows[0].card_number, "998877");
  assert.equal(rows[0].card_number_2, "112233");
  assert.equal(rows[0].name, undefined);
  assert.equal(rows[0].email, undefined);
  assert.throws(() => parseUserCsv("floor\n2\n", { mode: "update" }), /Missing columns: employee_id/);
});
