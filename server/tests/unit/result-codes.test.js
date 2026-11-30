import assert from "node:assert/strict";
import { test } from "node:test";
import { RESULT_CODES, getRefCode, setResultHeaders, withResultCode } from "../../lib/result-codes.js";
import { HttpError, forbidden } from "../../lib/http-error.js";

const CODE_PATTERN = /^[A-Z][A-Z0-9_]+$/;
const REF_CODE_PATTERN = /^(DR|CI|BK|AU|RM|US|ST|SY)-([245][0-9]{2})-[1-9][0-9]*$/;

test("every RESULT_CODES entry has valid format, matching status/domain, and unique refCode", () => {
  const seenRefCodes = new Set();
  const entries = Object.entries(RESULT_CODES);
  assert.ok(entries.length > 0);

  for (const [key, entry] of entries) {
    assert.match(key, CODE_PATTERN, `Invalid code key: ${key}`);
    assert.equal(entry.code, key, `Mismatched entry.code for ${key}`);
    assert.match(entry.refCode, REF_CODE_PATTERN, `Invalid refCode format: ${entry.refCode}`);

    const match = entry.refCode.match(REF_CODE_PATTERN);
    assert.equal(match[1], entry.domain, `Domain mismatch for ${key}`);
    assert.equal(Number(match[2]), entry.status, `HTTP status mismatch for ${key}`);
    assert.equal(seenRefCodes.has(entry.refCode), false, `Duplicate refCode: ${entry.refCode}`);
    seenRefCodes.add(entry.refCode);
  }
});

test("required spec codes exist with exact refCode values", () => {
  const expected = {
    DOOR_OPENED: "DR-200-1",
    CHECKED_IN: "CI-200-1",
    MEETING_COMPLETED: "CI-200-2",
    INSTANT_BOOKED: "BK-200-1",
    SCHEDULED_BOOKED: "BK-200-2",
    MEETING_EXTENDED: "BK-200-3",
    EVENT_CREATED: "BK-200-4",
    EVENT_UPDATED: "BK-200-5",
    EVENT_CANCELLED: "BK-200-6",
    SIGNED_IN: "AU-200-1",
    SIGNED_OUT: "AU-200-2",
    SIGNED_UP: "AU-201-1",
    SETTINGS_UPDATED: "ST-200-1",
    INVALID_CARD: "DR-400-1",
    DOOR_MASTER_ONLY: "DR-403-1",
    DOOR_INVITED_ONLY: "DR-403-2",
    CHECK_IN_NOT_ALLOWED: "CI-403-1",
    EARLY_FINISH_NOT_ALLOWED: "CI-403-2",
    EXTEND_NOT_ALLOWED: "BK-403-3",
  };

  for (const [code, refCode] of Object.entries(expected)) {
    assert.ok(RESULT_CODES[code], `Missing code: ${code}`);
    assert.equal(RESULT_CODES[code].refCode, refCode, `Wrong refCode for ${code}`);
  }
});

test("getRefCode resolves registered codes and falls back safely for unknown codes", () => {
  assert.equal(getRefCode("DOOR_MASTER_ONLY", 403), "DR-403-1");
  assert.equal(getRefCode("UNKNOWN_CODE", 400), "SY-400-1");
  assert.equal(getRefCode("UNKNOWN_CODE", 403), "SY-400-1");
  assert.equal(getRefCode(undefined, 500), "SY-500-1");
  assert.equal(getRefCode("UNKNOWN_SERVER_FAILURE", 503), "SY-500-1");
});

test("withResultCode attaches code and refCode to plain objects and rejects invalid inputs", () => {
  const response = withResultCode("DOOR_OPENED", { message: "Door opened" });
  assert.deepEqual(response, {
    message: "Door opened",
    code: "DOOR_OPENED",
    refCode: "DR-200-1",
  });

  assert.throws(() => withResultCode("DOOR_OPENED", []), TypeError);
  assert.throws(() => withResultCode("DOOR_OPENED", null), TypeError);
  assert.throws(() => withResultCode("DOOR_OPENED", "ok"), TypeError);
  assert.throws(() => withResultCode("NOT_A_REAL_CODE", { ok: true }), Error);
});

test("setResultHeaders writes X-Result-Code and X-Ref-Code headers", () => {
  const headers = {};
  const mockRes = {
    set(name, value) {
      headers[name] = value;
    },
  };

  setResultHeaders(mockRes, "EVENT_UPDATED");
  assert.deepEqual(headers, {
    "X-Result-Code": "EVENT_UPDATED",
    "X-Ref-Code": "BK-200-5",
  });

  assert.throws(() => setResultHeaders(mockRes, "UNKNOWN_CODE"), Error);
});

test("HttpError and forbidden helper populate refCode and support specific 403 codes", () => {
  const specific = forbidden("Room available", "DOOR_MASTER_ONLY");
  assert.equal(specific instanceof HttpError, true);
  assert.equal(specific.status, 403);
  assert.equal(specific.code, "DOOR_MASTER_ONLY");
  assert.equal(specific.refCode, "DR-403-1");
  assert.equal(specific.message, "Room available");

  const defaultForbidden = forbidden();
  assert.equal(defaultForbidden.status, 403);
  assert.equal(defaultForbidden.code, "FORBIDDEN");
  assert.equal(defaultForbidden.refCode, "SY-403-1");
});
