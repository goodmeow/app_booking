# Status & Error Code Standardization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish a single central catalog of semantic `code` and short human-readable `refCode` (`<DOMAIN>-<HTTP>-<SEQ>`) values across server error/success responses, CMS i18n, receptionist documentation, and `AGENTS.md`, while remaining 100% backward-compatible with deployed kiosk APK `1.5.9 (36)`.

**Architecture:** Introduce `server/lib/result-codes.js` as the single source of truth for all status/error codes and helper functions (`getRefCode`, `withResultCode`, `setResultHeaders`). Wire `HttpError` and the central Express error handler in `server/server.js` so every API error automatically includes `refCode` in JSON and `ref_code` in logs, split generic kiosk `FORBIDDEN` errors into specific business codes, attach `code`/`refCode` to the 13 Phase-1 success actions (or `X-Result-Code`/`X-Ref-Code` headers on array responses), update CMS `api-error.js` + `id`/`en` locales, and publish `docs/receptionist-code-guide.md` + `AGENTS.md` rules.

**Tech Stack:** Node.js 22 (ESM), Express 4, `node:test`, React 17 + i18next (CMS client).

**Spec:** `docs/superpowers/specs/2026-11-30-status-code-design.md`

## Global Constraints

- **APK `1.5.9 (36)` compatibility:** Keep `INVALID_CARD` unchanged; keep HTTP status codes unchanged (`403` for door/check-in/extend/early-finish rejections, `400 INVALID_TIME` for `POST /api/kiosk/events/book`); keep all existing success object fields intact; never wrap array responses into objects (use `X-Result-Code` and `X-Ref-Code` headers instead).
- **Code naming:** `code` must match `/^[A-Z][A-Z0-9_]+$/`; server `refCode` must match `/^(DR|CI|BK|AU|RM|US|ST|SY)-[245][0-9]{2}-[1-9][0-9]*$/`; local tablet `refCode` entries (`SY-HW-*`, `SY-NET-*`) are documented only and never emitted as HTTP status codes.
- **Immutability:** Every `refCode` in `server/lib/result-codes.js` must be globally unique and never reused once assigned.
- **Human-readable code (`AGENTS.md`):** Clear names, one statement per line, multi-line SQL, comments only for non-obvious decisions, matching surrounding file style.
- **Node test caveat:** Server tests importing `pg`/`bcrypt` require `node_modules` installed; dependency-free unit tests (`server/lib/result-codes.js`, `client/tests/*`) run directly with `node --test`.

## Review Focus

- **Unregistered or missing error code passed to `HttpError` / error handler:** `getRefCode` must return `SY-500-1` for 500s and `SY-400-1` for unregistered non-500 codes, never `undefined` or throwing inside the error handler.
- **`withResultCode` called with an array or primitive payload:** Must throw a clear programmer error rather than mutating an array or silently producing broken JSON; array endpoints must use `setResultHeaders`.
- **Legacy `POST /api/events` array response vs modern object response:** `event.controller.js` must detect `Array.isArray(result)` and use `setResultHeaders(res, "EVENT_CREATED")` for legacy array responses and `withResultCode("EVENT_CREATED", result)` for modern object responses so legacy callers still receive an array.
- **CMS `getApiError` when `refCode` is present vs absent:** Must append `(Kode: <refCode>)` / `(Code: <refCode>)` cleanly when `error?.data?.refCode` is present without duplicating it or showing `undefined` when absent.
- **`kioskActionContext` callers (`checkInKioskEvent`, `finishKioskEvent`, `extendKioskEvent`):** Passing the wrong or omitted `forbiddenCode` must never mislabel a finish or extend rejection as `CHECK_IN_NOT_ALLOWED`.

---

### Task 1: Central Result Code Catalog & Error Handler Wiring

**Files:**
- Create: `server/lib/result-codes.js`
- Modify: `server/lib/http-error.js:1-14`
- Modify: `server/server.js:30-44`
- Test: `server/tests/unit/result-codes.test.js`

**Interfaces:**
- Consumes: none
- Produces:
  - `RESULT_CODES`: frozen map of `code -> { code, refCode, status, domain }`
  - `getRefCode(code, status = 400) -> string`
  - `withResultCode(code, payload) -> object` (returns `{ ...payload, code, refCode }`, throws if `code` is unknown or `payload` is null/array/non-object)
  - `setResultHeaders(res, code) -> void` (sets `X-Result-Code` and `X-Ref-Code`)
  - `HttpError(status, code, message, details)` with `this.refCode = getRefCode(code, status)`
  - `forbidden(message = "Forbidden", code = "FORBIDDEN") -> HttpError`

- [ ] **Step 1: Write failing unit tests for `result-codes.js` and `http-error.js`**

Create `server/tests/unit/result-codes.test.js` covering:
1. Every entry in `RESULT_CODES` has valid `SCREAMING_SNAKE_CASE` key matching `entry.code`, unique `refCode`, and valid format `/^(DR|CI|BK|AU|RM|US|ST|SY)-[245][0-9]{2}-[1-9][0-9]*$/` whose embedded HTTP status matches `entry.status`.
2. Required spec codes exist with exact `refCode` values: `DOOR_OPENED` (`DR-200-1`), `CHECKED_IN` (`CI-200-1`), `MEETING_COMPLETED` (`CI-200-2`), `INSTANT_BOOKED` (`BK-200-1`), `SCHEDULED_BOOKED` (`BK-200-2`), `MEETING_EXTENDED` (`BK-200-3`), `EVENT_CREATED` (`BK-200-4`), `EVENT_UPDATED` (`BK-200-5`), `EVENT_CANCELLED` (`BK-200-6`), `SIGNED_IN` (`AU-200-1`), `SIGNED_OUT` (`AU-200-2`), `SIGNED_UP` (`AU-201-1`), `SETTINGS_UPDATED` (`ST-200-1`), `INVALID_CARD` (`DR-400-1`), `DOOR_MASTER_ONLY` (`DR-403-1`), `DOOR_INVITED_ONLY` (`DR-403-2`), `CHECK_IN_NOT_ALLOWED` (`CI-403-1`), `EARLY_FINISH_NOT_ALLOWED` (`CI-403-2`), `EXTEND_NOT_ALLOWED` (`BK-403-3`).
3. `getRefCode("UNKNOWN_CODE", 400)` returns `"SY-400-1"` and `getRefCode(undefined, 500)` returns `"SY-500-1"`.
4. `withResultCode("DOOR_OPENED", { message: "Door opened" })` returns `{ message: "Door opened", code: "DOOR_OPENED", refCode: "DR-200-1" }`; passing an array or unknown code throws.
5. `setResultHeaders(res, "EVENT_UPDATED")` sets `X-Result-Code: EVENT_UPDATED` and `X-Ref-Code: BK-200-5`.
6. `forbidden("Room available", "DOOR_MASTER_ONLY")` creates an `HttpError` with `status === 403`, `code === "DOOR_MASTER_ONLY"`, `refCode === "DR-403-1"`, while `forbidden()` defaults to `code === "FORBIDDEN"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/tests/unit/result-codes.test.js`
Expected: FAIL (`Cannot find module '../../lib/result-codes.js'`).

- [ ] **Step 3: Implement `server/lib/result-codes.js`**

Create `server/lib/result-codes.js` containing:
- All 13 Phase-1 `2xx` success codes from Spec Section 5.3.A.
- All `DR`, `CI`, `BK` error codes from Spec Section 5.3.B–D.
- All existing `AU`, `RM`, `US`, `ST`, `SY` error codes from `client/domain/api-error.js` and `server/features/*` (including `FORBIDDEN`, `NOT_FOUND`, `CORS_ORIGIN`, `RATE_LIMITED`, `INTERNAL_ERROR`, `REQUEST_ERROR`, `INVALID_QUERY`, `INVALID_BACKUP_PATH`, `SUPER_ADMIN_ROLE_MISSING`, `TOO_MANY_PARTICIPANTS`, `TOO_MANY_ROOMS`, `INVALID_VISITOR`, `INVALID_BOOKING_KIND`, `INVALID_TIMEZONE`, `INVALID_LOCAL_TIME`, `PASSWORD_CHANGE_REQUIRED`, `SIGNUP_DISABLED`, `PROTECTED_ACCOUNT`, `ROOM_ALREADY_PAIRED`, `INVALID_FLOOR`, `INVALID_EMPLOYEE_ID`, `IMPORT_ROW_FAILED`, `SETUP_COMPLETED`).
- Export `RESULT_CODES`, `getRefCode(code, status = 400)`, `withResultCode(code, payload)`, and `setResultHeaders(res, code)`.

- [ ] **Step 4: Update `server/lib/http-error.js` and `server/server.js`**

- In `server/lib/http-error.js`: import `getRefCode`; set `this.refCode = getRefCode(code, status)` in `HttpError`; update `forbidden = (message = "Forbidden", code = "FORBIDDEN") => new HttpError(403, code, message)`.
- In `server/server.js:30-44`: import `getRefCode`; compute `const refCode = err.refCode || getRefCode(errorCode, status)`; include `ref_code: refCode` in `log(...)`; set headers `X-Result-Code` and `X-Ref-Code`; include `refCode` in the JSON response `{ error, code: errorCode, refCode, ...(details) }`.

- [ ] **Step 5: Run tests and syntax check**

Run: `node --check server/lib/result-codes.js server/lib/http-error.js server/server.js && node --test server/tests/unit/result-codes.test.js`
Expected: PASS (all tests green).

- [ ] **Step 6: Commit**

```bash
git add server/lib/result-codes.js server/lib/http-error.js server/server.js server/tests/unit/result-codes.test.js
git commit -m "feat(api): add central result code catalog and refCode error envelope"
```

---

### Task 2: Specific Kiosk `403` Codes & Kiosk Action Success Codes

**Files:**
- Modify: `server/features/kiosk/kiosk.service.js:269-296,387-423,499-525`
- Modify: `server/features/kiosk/kiosk.controller.js:66-99`
- Modify: `server/tests/unit/kiosk-door.test.js:59-122`
- Modify: `server/tests/regression/kiosk.test.js` (update `FORBIDDEN` assertions if any)

**Interfaces:**
- Consumes: `forbidden(message, code)` from `server/lib/http-error.js`; `withResultCode(code, payload)` from `server/lib/result-codes.js`
- Produces:
  - `authorizeKioskDoor`: throws `DOOR_MASTER_ONLY` (`DR-403-1`) when room is available and card is non-master; throws `DOOR_INVITED_ONLY` (`DR-403-2`) when active meeting has `door_access === "invited"` and `!meeting.card_allowed`.
  - `kioskActionContext({ eventId, cardNumber, room, forbiddenCode }, execute)`: defaults `forbiddenCode = "FORBIDDEN"`, throws `forbidden("Card is not authorized for this meeting", forbiddenCode)`.
  - `checkInKioskEvent` passes `forbiddenCode: "CHECK_IN_NOT_ALLOWED"`; `finishKioskEvent` passes `forbiddenCode: "EARLY_FINISH_NOT_ALLOWED"`; `extendKioskEvent` passes `forbiddenCode: "EXTEND_NOT_ALLOWED"`.
  - Kiosk controller responses: `doorOpen` (`DOOR_OPENED`), `checkIn` (`CHECKED_IN`), `completeEvent` & `earlyFinish` (`MEETING_COMPLETED`), `instantBooking` (`INSTANT_BOOKED`), `bookSlot` (`SCHEDULED_BOOKED`), `extendEvent` (`MEETING_EXTENDED`).

- [ ] **Step 1: Update `server/tests/unit/kiosk-door.test.js` for new door `403` codes**

Update assertions in `server/tests/unit/kiosk-door.test.js`:
- Available room with non-master employee card: `error.status === 403 && error.code === "DOOR_MASTER_ONLY" && error.refCode === "DR-403-1"`.
- Active `invited` meeting with unauthorized employee card: `error.status === 403 && error.code === "DOOR_INVITED_ONLY" && error.refCode === "DR-403-2"`.

- [ ] **Step 2: Update `server/features/kiosk/kiosk.service.js`**

- In `authorizeKioskDoor`:
  - Available room denial: `throw forbidden("Door is reserved for master cards when the room is available", "DOOR_MASTER_ONLY");`
  - Invited-only denial: `throw forbidden("Card is not authorized for this meeting", "DOOR_INVITED_ONLY");`
- In `kioskActionContext`: accept `forbiddenCode = "FORBIDDEN"` and pass it to `forbidden("Card is not authorized for this meeting", forbiddenCode)`.
- Pass `"CHECK_IN_NOT_ALLOWED"` in `checkInKioskEvent`, `"EARLY_FINISH_NOT_ALLOWED"` in `finishKioskEvent`, and `"EXTEND_NOT_ALLOWED"` in `extendKioskEvent`.

- [ ] **Step 3: Update `server/features/kiosk/kiosk.controller.js`**

Import `withResultCode` from `../../lib/result-codes.js` and wrap the 7 kiosk action JSON responses:
- `doorOpen` → `withResultCode("DOOR_OPENED", { message: "Door opened" })`
- `checkIn` → `withResultCode("CHECKED_IN", result)`
- `completeEvent` → `withResultCode("MEETING_COMPLETED", result)`
- `earlyFinish` → `withResultCode("MEETING_COMPLETED", result)`
- `instantBooking` → `withResultCode("INSTANT_BOOKED", result)`
- `bookSlot` → `withResultCode("SCHEDULED_BOOKED", result)`
- `extendEvent` → `withResultCode("MEETING_EXTENDED", result)`

- [ ] **Step 4: Verify syntax and run tests**

Run: `node --check server/features/kiosk/kiosk.service.js server/features/kiosk/kiosk.controller.js server/tests/unit/kiosk-door.test.js`
If `node_modules` is present, run: `node --test server/tests/unit/kiosk-door.test.js server/tests/unit/auth-kiosk-fixes.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/features/kiosk/kiosk.service.js server/features/kiosk/kiosk.controller.js server/tests/unit/kiosk-door.test.js
git commit -m "feat(kiosk): emit specific 403 reason codes and action result codes"
```

---

### Task 3: Event, Auth, and Settings Success Codes

**Files:**
- Modify: `server/features/events/event.controller.js:36-77`
- Modify: `server/features/auth/auth.controller.js:9-46`
- Modify: `server/features/settings/setting.controller.js:56-130` (where `PUT /api/settings` responds `{ status: "updated" }`)

**Interfaces:**
- Consumes: `withResultCode(code, payload)` and `setResultHeaders(res, code)` from `server/lib/result-codes.js`
- Produces:
  - `POST /api/events`: if `Array.isArray(result)`, `setResultHeaders(res, "EVENT_CREATED")` and send array unchanged; else `withResultCode("EVENT_CREATED", result)`.
  - `PUT /api/events`, `PATCH /api/events/:eventId`: `setResultHeaders(res, "EVENT_UPDATED")` and send array unchanged.
  - `PUT /api/events/delete`, `DELETE /api/events/:eventId`: if `Array.isArray(result)`, `setResultHeaders(res, "EVENT_CANCELLED")`; else `withResultCode("EVENT_CANCELLED", result)`.
  - `PUT /api/events/check-in`: `withResultCode("CHECKED_IN", result)`.
  - `PUT /api/events/early-finish`: `withResultCode("MEETING_COMPLETED", result)`.
  - `POST /api/auth/signin`: `withResultCode("SIGNED_IN", { token, user: publicPrincipal(principal) })`.
  - `POST /api/auth/signup`: `res.status(201).json(withResultCode("SIGNED_UP", { message: "Successfully signed up!" }))`.
  - `GET /api/auth/signout`: `withResultCode("SIGNED_OUT", { message: "signed out" })`.
  - `POST /api/door-open`: `withResultCode("DOOR_OPENED", { message: "Door opened" })`.
  - `PUT /api/settings`: `withResultCode("SETTINGS_UPDATED", { status: "updated" })`.

- [ ] **Step 1: Add helper `sendSuccess(res, code, result)` in `server/features/events/event.controller.js`**

Helper sends `setResultHeaders(res, code)` + `res.json(result)` when `Array.isArray(result)` or `!result || typeof result !== "object"`, and `res.json(withResultCode(code, result))` otherwise. Wire `create`, `update`, `cancel`, `checkIn`, and `earlyFinish`.

- [ ] **Step 2: Wire `withResultCode` in `server/features/auth/auth.controller.js` and `server/features/settings/setting.controller.js`**

Update `signin`, `signup`, `signout`, `doorOpen` in `auth.controller.js` and `update` in `setting.controller.js`.

- [ ] **Step 3: Verify syntax**

Run: `node --check server/features/events/event.controller.js server/features/auth/auth.controller.js server/features/settings/setting.controller.js`
Expected: Exit code 0.

- [ ] **Step 4: Commit**

```bash
git add server/features/events/event.controller.js server/features/auth/auth.controller.js server/features/settings/setting.controller.js
git commit -m "feat(api): attach phase-1 success result codes to events, auth, and settings"
```

---

### Task 4: CMS Client Error Mapping, `refCode` Formatting, and Locales

**Files:**
- Modify: `client/domain/api-error.js:1-67`
- Modify: `client/locales/id/common.json` (`apiErrors` block)
- Modify: `client/locales/en/common.json` (`apiErrors` block)
- Create: `client/tests/api-error.test.js`

**Interfaces:**
- Consumes: API error envelope `{ error, code, refCode?, details? }`
- Produces:
  - `API_ERROR_KEYS` mapping including `DOOR_MASTER_ONLY`, `DOOR_INVITED_ONLY`, `CHECK_IN_NOT_ALLOWED`, `EARLY_FINISH_NOT_ALLOWED`, `EXTEND_NOT_ALLOWED`, `FLOOR_REQUIRED`, `FLOOR_RESTRICTED`, `NOT_CHECKED_IN`, `EXTEND_WINDOW`, `NO_FREE_WINDOW`, `SIGNUP_DISABLED`, `PASSWORD_CHANGE_REQUIRED`, `PROTECTED_ACCOUNT`, `ROOM_ALREADY_PAIRED`.
  - `getApiError(error, fallback, translate)` appends ` (${codeLabel}: ${refCode})` when `error?.data?.refCode` (or `error?.refCode`) is a non-empty string, and omits it cleanly when absent.

- [ ] **Step 1: Write failing client test `client/tests/api-error.test.js`**

Test:
1. `getApiError({ data: { code: "DOOR_MASTER_ONLY", refCode: "DR-403-1" } }, "", translate)` returns the mapped `doorMasterOnly` translation with `DR-403-1` appended.
2. `getApiError({ data: { code: "DOOR_INVITED_ONLY" } }, "", translate)` returns the mapped `doorInvitedOnly` translation without `undefined` or empty parentheses.
3. All new codes (`DOOR_MASTER_ONLY`, `DOOR_INVITED_ONLY`, `CHECK_IN_NOT_ALLOWED`, `EARLY_FINISH_NOT_ALLOWED`, `EXTEND_NOT_ALLOWED`) exist in `API_ERROR_KEYS` and have non-empty strings in both `client/locales/id/common.json` and `client/locales/en/common.json`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test client/tests/api-error.test.js`
Expected: FAIL.

- [ ] **Step 3: Update `client/domain/api-error.js` and `client/locales/{id,en}/common.json`**

- Add the new entries to `API_ERROR_KEYS` in `client/domain/api-error.js`.
- Format optional `refCode` in `getApiError` using a localized label (`common:apiErrors.codeLabel`, e.g. `"Kode"` in `id`, `"Code"` in `en`).
- Add polite office-Indonesian and English translations in `client/locales/id/common.json` and `client/locales/en/common.json`.

- [ ] **Step 4: Run client tests**

Run: `node --test client/tests/api-error.test.js client/tests/calendar-contract.test.js client/tests/event-contract.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add client/domain/api-error.js client/locales/id/common.json client/locales/en/common.json client/tests/api-error.test.js
git commit -m "feat(client): map specific door/kiosk error codes and display refCode"
```

---

### Task 5: Agent Convention (`AGENTS.md`), API Reference, and Receptionist Cheat Sheet

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/api-reference.md`
- Create: `docs/receptionist-code-guide.md`

**Interfaces:**
- Consumes: Finalized `RESULT_CODES` entries from `server/lib/result-codes.js`
- Produces:
  - `AGENTS.md`: new section `## Konvensi kode status & error (wajib)` encoding the 5 rules from Spec Section 5.5.
  - `docs/api-reference.md`: updated Section 1 envelope (`refCode`, `X-Result-Code`, `X-Ref-Code`) and updated Kiosk `403` error codes (`DOOR_MASTER_ONLY`, `DOOR_INVITED_ONLY`, `CHECK_IN_NOT_ALLOWED`, `EARLY_FINISH_NOT_ALLOWED`, `EXTEND_NOT_ALLOWED`).
  - `docs/receptionist-code-guide.md`: concise Indonesian quick-reference table for receptionists and IT covering `DR-*`, `CI-*`, `BK-*`, and `SY-*` (including local tablet `SY-HW-1`, `SY-NET-1`) with plain meaning and immediate action steps.

- [ ] **Step 1: Add `## Konvensi kode status & error (wajib)` to `AGENTS.md`**

Append the 5 mandatory rules from Spec Section 5.5 in concise Indonesian matching the existing `AGENTS.md` style.

- [ ] **Step 2: Create `docs/receptionist-code-guide.md`**

Write a scannable one-page Indonesian cheat sheet grouped by prefix (`DR`, `CI`, `BK`, `SY`) showing: `Kode`, `Situasi di Layar Tablet`, `Penjelasan untuk Karyawan`, and `Langkah Cepat Resepsionis / IT`.

- [ ] **Step 3: Update `docs/api-reference.md`**

Update Section 1 (`Konvensi`) with `refCode`, `code` on action success responses, and `X-Result-Code`/`X-Ref-Code` headers on array responses; update Section 7 (`Kiosk`) with the split `403` codes and reference `docs/receptionist-code-guide.md`.

- [ ] **Step 4: Cross-check every `refCode` in docs against `server/lib/result-codes.js`**

Run: `node --test server/tests/unit/result-codes.test.js client/tests/api-error.test.js`
Expected: PASS, and all documented `refCode` values match `server/lib/result-codes.js` (except tablet-local `SY-HW-1` / `SY-NET-1`).

- [ ] **Step 5: Commit**

```bash
git add AGENTS.md docs/api-reference.md docs/receptionist-code-guide.md
git commit -m "docs(codes): add AGENTS.md convention, API reference updates, and receptionist guide"
```
