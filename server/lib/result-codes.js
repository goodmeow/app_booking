// Central catalog of API status and error codes.
// Once a refCode (<DOMAIN>-<HTTP>-<SEQ>) is assigned, never reuse its number.
const defineCode = (code, refCode, status, domain) =>
  Object.freeze({
    code,
    refCode,
    status,
    domain,
  });

const CATALOG = [
  // Phase-1 success codes (2xx)
  defineCode("DOOR_OPENED", "DR-200-1", 200, "DR"),
  defineCode("CHECKED_IN", "CI-200-1", 200, "CI"),
  defineCode("MEETING_COMPLETED", "CI-200-2", 200, "CI"),
  defineCode("INSTANT_BOOKED", "BK-200-1", 200, "BK"),
  defineCode("SCHEDULED_BOOKED", "BK-200-2", 200, "BK"),
  defineCode("MEETING_EXTENDED", "BK-200-3", 200, "BK"),
  defineCode("EVENT_CREATED", "BK-200-4", 200, "BK"),
  defineCode("EVENT_UPDATED", "BK-200-5", 200, "BK"),
  defineCode("EVENT_CANCELLED", "BK-200-6", 200, "BK"),
  defineCode("SIGNED_IN", "AU-200-1", 200, "AU"),
  defineCode("SIGNED_OUT", "AU-200-2", 200, "AU"),
  defineCode("SIGNED_UP", "AU-201-1", 201, "AU"),
  defineCode("SETTINGS_UPDATED", "ST-200-1", 200, "ST"),

  // Door errors (DR)
  defineCode("INVALID_CARD", "DR-400-1", 400, "DR"),
  defineCode("DOOR_MASTER_ONLY", "DR-403-1", 403, "DR"),
  defineCode("DOOR_INVITED_ONLY", "DR-403-2", 403, "DR"),

  // Check-in and finish errors (CI)
  defineCode("INVALID_CHECK_IN", "CI-400-1", 400, "CI"),
  defineCode("CHECK_IN_NOT_ALLOWED", "CI-403-1", 403, "CI"),
  defineCode("EARLY_FINISH_NOT_ALLOWED", "CI-403-2", 403, "CI"),
  defineCode("CHECK_IN_WINDOW", "CI-409-1", 409, "CI"),
  defineCode("ALREADY_CHECKED_IN", "CI-409-2", 409, "CI"),
  defineCode("EARLY_FINISH_WINDOW", "CI-409-3", 409, "CI"),

  // Booking, schedule, and extend errors (BK)
  defineCode("INVALID_EVENT", "BK-400-1", 400, "BK"),
  defineCode("INVALID_RANGE", "BK-400-2", 400, "BK"),
  defineCode("INVALID_TIME", "BK-400-3", 400, "BK"),
  defineCode("START_IN_PAST", "BK-400-4", 400, "BK"),
  defineCode("BOOKING_DURATION_LIMIT", "BK-400-5", 400, "BK"),
  defineCode("ROOM_REQUIRED", "BK-400-6", 400, "BK"),
  defineCode("INVALID_DOOR_ACCESS", "BK-400-7", 400, "BK"),
  defineCode("INVALID_SCOPE", "BK-400-8", 400, "BK"),
  defineCode("INVALID_RECURRENCE", "BK-400-9", 400, "BK"),
  defineCode("RECURRENCE_LIMIT", "BK-400-10", 400, "BK"),
  defineCode("INVALID_ORGANIZER", "BK-400-11", 400, "BK"),
  defineCode("INVALID_ATTENDEE", "BK-400-12", 400, "BK"),
  defineCode("INVALID_VISITOR", "BK-400-13", 400, "BK"),
  defineCode("TOO_MANY_PARTICIPANTS", "BK-400-14", 400, "BK"),
  defineCode("TOO_MANY_ROOMS", "BK-400-15", 400, "BK"),
  defineCode("INVALID_BOOKING_KIND", "BK-400-16", 400, "BK"),
  defineCode("INVALID_TIMEZONE", "BK-400-17", 400, "BK"),
  defineCode("INVALID_LOCAL_TIME", "BK-400-18", 400, "BK"),
  defineCode("RANGE_TOO_LARGE", "BK-400-19", 400, "BK"),
  defineCode("FLOOR_RESTRICTED", "BK-403-1", 403, "BK"),
  defineCode("FLOOR_REQUIRED", "BK-403-2", 403, "BK"),
  defineCode("EXTEND_NOT_ALLOWED", "BK-403-3", 403, "BK"),
  defineCode("ROOM_CONFLICT", "BK-409-1", 409, "BK"),
  defineCode("NO_FREE_WINDOW", "BK-409-2", 409, "BK"),
  defineCode("NOT_CHECKED_IN", "BK-409-3", 409, "BK"),
  defineCode("EXTEND_WINDOW", "BK-409-4", 409, "BK"),

  // Authentication, identity, and card errors (AU)
  defineCode("INVALID_EMAIL", "AU-400-1", 400, "AU"),
  defineCode("INVALID_USERNAME", "AU-400-2", 400, "AU"),
  defineCode("INVALID_PASSWORD", "AU-400-3", 400, "AU"),
  defineCode("INVALID_SIGNUP", "AU-400-4", 400, "AU"),
  defineCode("INVALID_CARD_STATUS", "AU-400-5", 400, "AU"),
  defineCode("INVALID_CREDENTIALS", "AU-401-1", 401, "AU"),
  defineCode("AUTH_REQUIRED", "AU-401-2", 401, "AU"),
  defineCode("INVALID_TOKEN", "AU-401-3", 401, "AU"),
  defineCode("INACTIVE_PRINCIPAL", "AU-401-4", 401, "AU"),
  defineCode("PASSWORD_CHANGE_REQUIRED", "AU-403-1", 403, "AU"),
  defineCode("SIGNUP_DISABLED", "AU-403-2", 403, "AU"),
  defineCode("IDENTITY_EXISTS", "AU-409-1", 409, "AU"),
  defineCode("CARD_EXISTS", "AU-409-2", 409, "AU"),
  defineCode("CARD_ALREADY_ACTIVE", "AU-409-3", 409, "AU"),
  defineCode("CARD_ALREADY_LOST", "AU-409-4", 409, "AU"),
  defineCode("CARD_LIMIT", "AU-409-5", 409, "AU"),

  // Room errors (RM)
  defineCode("INVALID_ROOM", "RM-400-1", 400, "RM"),
  defineCode("INVALID_FLOOR", "RM-400-2", 400, "RM"),
  defineCode("ROOM_ALREADY_PAIRED", "RM-409-1", 409, "RM"),

  // User and CSV import errors (US)
  defineCode("INVALID_USER", "US-400-1", 400, "US"),
  defineCode("INVALID_ROLE", "US-400-2", 400, "US"),
  defineCode("INVALID_EMPLOYEE_ID", "US-400-3", 400, "US"),
  defineCode("DUPLICATE_EMPLOYEE_ID", "US-400-4", 400, "US"),
  defineCode("INVALID_IMPORT", "US-400-5", 400, "US"),
  defineCode("IMPORT_ROW_FAILED", "US-400-6", 400, "US"),
  defineCode("PROTECTED_ACCOUNT", "US-403-1", 403, "US"),
  defineCode("EMPLOYEE_ID_EXISTS", "US-409-1", 409, "US"),
  defineCode("LAST_ADMIN", "US-409-2", 409, "US"),

  // Settings, backup, branding, menu access, and setup errors (ST)
  defineCode("INVALID_SETTINGS", "ST-400-1", 400, "ST"),
  defineCode("INVALID_SETUP", "ST-400-2", 400, "ST"),
  defineCode("SUPER_ADMIN_ROLE_MISSING", "ST-400-3", 400, "ST"),
  defineCode("INVALID_BACKUP_PATH", "ST-400-4", 400, "ST"),
  defineCode("BACKUP_DISABLED", "ST-400-5", 400, "ST"),
  defineCode("BACKUP_RUNNING", "ST-400-6", 400, "ST"),
  defineCode("BACKUP_SETTINGS_MISSING", "ST-400-7", 400, "ST"),
  defineCode("INVALID_BRANDING", "ST-400-8", 400, "ST"),
  defineCode("INVALID_MENU_ACCESS", "ST-400-9", 400, "ST"),
  defineCode("SETUP_COMPLETED", "ST-409-1", 409, "ST"),

  // System, kiosk device, rate-limit, CORS, and fallback errors (SY)
  defineCode("REQUEST_ERROR", "SY-400-1", 400, "SY"),
  defineCode("INVALID_QUERY", "SY-400-2", 400, "SY"),
  defineCode("INVALID_KIOSK_ACTION", "SY-400-3", 400, "SY"),
  defineCode("INVALID_KIOSK_CAPABILITIES", "SY-400-4", 400, "SY"),
  defineCode("INVALID_KIOSK_CREDENTIALS", "SY-401-1", 401, "SY"),
  defineCode("INVALID_KIOSK_TOKEN", "SY-401-2", 401, "SY"),
  defineCode("INVALID_KIOSK_REFRESH", "SY-401-3", 401, "SY"),
  defineCode("KIOSK_AUTH_REQUIRED", "SY-401-4", 401, "SY"),
  defineCode("INACTIVE_KIOSK_DEVICE", "SY-401-5", 401, "SY"),
  defineCode("FORBIDDEN", "SY-403-1", 403, "SY"),
  defineCode("CORS_ORIGIN", "SY-403-2", 403, "SY"),
  defineCode("NOT_FOUND", "SY-404-1", 404, "SY"),
  defineCode("RATE_LIMITED", "SY-429-1", 429, "SY"),
  defineCode("INTERNAL_ERROR", "SY-500-1", 500, "SY"),
];

export const RESULT_CODES = Object.freeze(
  Object.fromEntries(CATALOG.map((entry) => [entry.code, entry])),
);

export const getRefCode = (code, status = 400) => {
  if (typeof code === "string" && Object.hasOwn(RESULT_CODES, code)) {
    return RESULT_CODES[code].refCode;
  }
  if (Number(status) >= 500) {
    return RESULT_CODES.INTERNAL_ERROR.refCode;
  }
  return RESULT_CODES.REQUEST_ERROR.refCode;
};

export const withResultCode = (code, payload) => {
  if (typeof code !== "string" || !Object.hasOwn(RESULT_CODES, code)) {
    throw new Error(`Unknown result code: ${String(code)}`);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("withResultCode requires a plain object payload");
  }
  const entry = RESULT_CODES[code];
  return {
    ...payload,
    code: entry.code,
    refCode: entry.refCode,
  };
};

export const setResultHeaders = (res, code) => {
  if (typeof code !== "string" || !Object.hasOwn(RESULT_CODES, code)) {
    throw new Error(`Unknown result code: ${String(code)}`);
  }
  const entry = RESULT_CODES[code];
  if (typeof res?.set === "function") {
    res.set("X-Result-Code", entry.code);
    res.set("X-Ref-Code", entry.refCode);
    return;
  }
  if (typeof res?.setHeader === "function") {
    res.setHeader("X-Result-Code", entry.code);
    res.setHeader("X-Ref-Code", entry.refCode);
  }
};
