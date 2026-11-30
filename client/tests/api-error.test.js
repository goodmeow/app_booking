import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { API_ERROR_KEYS, getApiError } from "../domain/api-error.js";

const readCommonLocale = (language) =>
  JSON.parse(fs.readFileSync(new URL(`../locales/${language}/common.json`, import.meta.url), "utf8"));

const resolveCatalogKey = (catalog, key) => {
  const path = key.startsWith("common:") ? key.slice("common:".length) : key;
  return path.split(".").reduce((current, segment) => current?.[segment], catalog);
};

const createTranslator = (catalog) => (key) => {
  const value = resolveCatalogKey(catalog, key);
  return typeof value === "string" ? value : key;
};

const idCommon = readCommonLocale("id");
const enCommon = readCommonLocale("en");
const translateId = createTranslator(idCommon);
const translateEn = createTranslator(enCommon);

test("maps DOOR_MASTER_ONLY and appends localized refCode when present", () => {
  const error = { data: { code: "DOOR_MASTER_ONLY", refCode: "DR-403-1" } };

  assert.equal(
    getApiError(error, "", translateId),
    `${idCommon.apiErrors.doorMasterOnly} (${idCommon.apiErrors.codeLabel}: DR-403-1)`,
  );
  assert.equal(
    getApiError(error, "", translateEn),
    `${enCommon.apiErrors.doorMasterOnly} (${enCommon.apiErrors.codeLabel}: DR-403-1)`,
  );
});

test("maps DOOR_INVITED_ONLY without refCode cleanly", () => {
  const error = { data: { code: "DOOR_INVITED_ONLY" } };
  const indonesian = getApiError(error, "", translateId);
  const english = getApiError(error, "", translateEn);

  assert.equal(indonesian, idCommon.apiErrors.doorInvitedOnly);
  assert.equal(english, enCommon.apiErrors.doorInvitedOnly);
  assert.doesNotMatch(indonesian, /undefined|\(\s*\)/);
  assert.doesNotMatch(english, /undefined|\(\s*\)/);
});

test("supports top-level refCode, ignores blank refCode, and avoids duplicating refCode", () => {
  assert.equal(
    getApiError({ code: "CHECK_IN_NOT_ALLOWED", refCode: "CI-403-1" }, "", translateEn),
    `${enCommon.apiErrors.checkInNotAllowed} (${enCommon.apiErrors.codeLabel}: CI-403-1)`,
  );
  assert.equal(
    getApiError({ data: { code: "EXTEND_NOT_ALLOWED", refCode: "   " } }, "", translateEn),
    enCommon.apiErrors.extendNotAllowed,
  );
  assert.equal(
    getApiError({ data: { error: "Server error (Code: SY-500-1)", refCode: "SY-500-1" } }, "", translateEn),
    "Server error (Code: SY-500-1)",
  );
});

test("maps all standardized error codes and resolves every API_ERROR_KEYS entry in id and en locales", () => {
  const requiredCodes = [
    "DOOR_MASTER_ONLY",
    "DOOR_INVITED_ONLY",
    "CHECK_IN_NOT_ALLOWED",
    "EARLY_FINISH_NOT_ALLOWED",
    "EXTEND_NOT_ALLOWED",
    "FLOOR_REQUIRED",
    "FLOOR_RESTRICTED",
    "NOT_CHECKED_IN",
    "EXTEND_WINDOW",
    "NO_FREE_WINDOW",
    "SIGNUP_DISABLED",
    "PASSWORD_CHANGE_REQUIRED",
    "PROTECTED_ACCOUNT",
    "ROOM_ALREADY_PAIRED",
  ];

  for (const code of requiredCodes) {
    assert.equal(typeof API_ERROR_KEYS[code], "string", `missing API_ERROR_KEYS.${code}`);
  }

  assert.equal(idCommon.apiErrors.codeLabel, "Kode");
  assert.equal(enCommon.apiErrors.codeLabel, "Code");

  for (const [code, translationKey] of Object.entries(API_ERROR_KEYS)) {
    const idValue = resolveCatalogKey(idCommon, translationKey);
    const enValue = resolveCatalogKey(enCommon, translationKey);

    assert.equal(typeof idValue, "string", `id missing ${translationKey} for ${code}`);
    assert.notEqual(idValue.trim(), "", `id empty ${translationKey} for ${code}`);
    assert.equal(typeof enValue, "string", `en missing ${translationKey} for ${code}`);
    assert.notEqual(enValue.trim(), "", `en empty ${translationKey} for ${code}`);
  }
});
