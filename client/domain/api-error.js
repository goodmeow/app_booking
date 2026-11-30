let defaultTranslate = (key) => key;

try {
  const { default: i18n } = await import("../i18n/index.js");
  defaultTranslate = i18n.t.bind(i18n);
} catch {
  // Allows dependency-free unit tests to import API_ERROR_KEYS and getApiError
  // with a custom translate function when node_modules is not installed.
}

export const API_ERROR_KEYS = {
  AUTH_REQUIRED: "apiErrors.authenticationRequired",
  INVALID_TOKEN: "apiErrors.authenticationRequired",
  INACTIVE_PRINCIPAL: "apiErrors.authenticationRequired",
  INVALID_CREDENTIALS: "apiErrors.invalidCredentials",
  PASSWORD_CHANGE_REQUIRED: "apiErrors.passwordChangeRequired",
  SIGNUP_DISABLED: "apiErrors.signupDisabled",
  PROTECTED_ACCOUNT: "apiErrors.protectedAccount",
  FORBIDDEN: "apiErrors.forbidden",
  CORS_ORIGIN: "apiErrors.corsOrigin",
  NOT_FOUND: "apiErrors.notFound",
  RATE_LIMITED: "apiErrors.rateLimited",
  IDENTITY_EXISTS: "apiErrors.identityExists",
  CARD_EXISTS: "apiErrors.cardExists",
  INVALID_EMAIL: "apiErrors.invalidEmail",
  INVALID_USERNAME: "apiErrors.invalidUsername",
  INVALID_PASSWORD: "apiErrors.invalidPassword",
  INVALID_CARD: "apiErrors.invalidCard",
  DOOR_MASTER_ONLY: "apiErrors.doorMasterOnly",
  DOOR_INVITED_ONLY: "apiErrors.doorInvitedOnly",
  INVALID_ROOM: "apiErrors.invalidRoom",
  INVALID_USER: "apiErrors.invalidUser",
  INVALID_SIGNUP: "apiErrors.invalidRequest",
  INVALID_EVENT: "apiErrors.invalidRequest",
  INVALID_ATTENDEE: "apiErrors.invalidRequest",
  INVALID_BOOKING_KIND: "apiErrors.invalidRequest",
  INVALID_DOOR_ACCESS: "apiErrors.invalidRequest",
  INVALID_VISITOR: "apiErrors.invalidVisitor",
  INVALID_ORGANIZER: "apiErrors.invalidOrganizer",
  INVALID_SCOPE: "apiErrors.invalidRequest",
  INVALID_SETTINGS: "apiErrors.invalidRequest",
  INVALID_SETUP: "apiErrors.invalidRequest",
  EMPLOYEE_ID_EXISTS: "apiErrors.employeeIdExists",
  SETUP_COMPLETED: "apiErrors.setupCompleted",
  INVALID_TIME: "apiErrors.invalidTime",
  INVALID_TIMEZONE: "apiErrors.invalidTime",
  INVALID_LOCAL_TIME: "apiErrors.invalidTime",
  INVALID_RECURRENCE: "apiErrors.invalidRecurrence",
  ROOM_REQUIRED: "apiErrors.roomRequired",
  FLOOR_REQUIRED: "apiErrors.floorRequired",
  FLOOR_RESTRICTED: "apiErrors.floorRestricted",
  INVALID_RANGE: "apiErrors.invalidRange",
  START_IN_PAST: "apiErrors.startInPast",
  ROOM_CONFLICT: "apiErrors.roomConflict",
  NO_FREE_WINDOW: "apiErrors.noFreeWindow",
  NOT_CHECKED_IN: "apiErrors.notCheckedIn",
  EXTEND_WINDOW: "apiErrors.extendWindow",
  BOOKING_DURATION_LIMIT: "apiErrors.bookingDurationLimit",
  RECURRENCE_LIMIT: "apiErrors.recurrenceLimit",
  ALREADY_CHECKED_IN: "apiErrors.alreadyCheckedIn",
  CHECK_IN_WINDOW: "apiErrors.checkInWindow",
  CHECK_IN_NOT_ALLOWED: "apiErrors.checkInNotAllowed",
  EARLY_FINISH_WINDOW: "apiErrors.earlyFinishWindow",
  EARLY_FINISH_NOT_ALLOWED: "apiErrors.earlyFinishNotAllowed",
  EXTEND_NOT_ALLOWED: "apiErrors.extendNotAllowed",
  INVALID_CHECK_IN: "apiErrors.invalidKioskAction",
  INVALID_KIOSK_ACTION: "apiErrors.invalidKioskAction",
  INVALID_KIOSK_CAPABILITIES: "apiErrors.invalidKioskAction",
  INVALID_KIOSK_CREDENTIALS: "apiErrors.invalidKioskCredentials",
  INVALID_KIOSK_REFRESH: "apiErrors.kioskProvisioningRequired",
  INVALID_KIOSK_TOKEN: "apiErrors.kioskAuthenticationRequired",
  KIOSK_AUTH_REQUIRED: "apiErrors.kioskAuthenticationRequired",
  INACTIVE_KIOSK_DEVICE: "apiErrors.kioskAuthenticationRequired",
  ROOM_ALREADY_PAIRED: "apiErrors.roomAlreadyPaired",
  INTERNAL_ERROR: "apiErrors.requestFailed",
  REQUEST_ERROR: "apiErrors.requestFailed",
};

const resolveBaseMessage = (error, fallback, translate) => {
  const code = error?.data?.code || error?.code;

  // The server message carries the actual 200/366 limit; the generic
  // translation does not help the user correct the form.
  if (code === "RECURRENCE_LIMIT" && error?.data?.error) {
    return error.data.error;
  }

  const translationKey = API_ERROR_KEYS[code];
  if (translationKey) {
    return translate(`common:${translationKey}`);
  }

  if (code) {
    return fallback || translate("common:apiErrors.requestFailed");
  }

  return error?.data?.error || error?.error || error?.message || fallback || translate("common:states.error");
};

const appendRefCode = (message, refCode, translate) => {
  if (!refCode || !message || message.includes(refCode)) {
    return message;
  }

  const translatedLabel = translate("common:apiErrors.codeLabel");
  const hasLabel =
    typeof translatedLabel === "string" &&
    translatedLabel.trim() !== "" &&
    translatedLabel !== "common:apiErrors.codeLabel";
  const codeLabel = hasLabel ? translatedLabel.trim() : "Code";

  return `${message} (${codeLabel}: ${refCode})`;
};

export const getApiError = (error, fallback, translate = defaultTranslate) => {
  const baseMessage = resolveBaseMessage(error, fallback, translate);
  const rawRefCode = error?.data?.refCode ?? error?.refCode;
  const refCode = typeof rawRefCode === "string" ? rawRefCode.trim() : "";

  return appendRefCode(baseMessage, refCode, translate);
};
