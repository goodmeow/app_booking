import { ROLE_IDS } from "../roles.js";
import { primaryCardNumber, secondaryCardNumber } from "../../management/users/user-cards.js";

const CSV_HEADERS = ["employee_id", "name", "email", "role", "floor", "card_number", "card_number_2"];

const ROLE_NAMES = {
  [ROLE_IDS.ADMIN]: "admin",
  [ROLE_IDS.RECEPTIONIST]: "receptionist",
  [ROLE_IDS.USER]: "user",
};

const escapeCsvField = (value) => {
  const text = String(value ?? "");
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const formatFloors = (user) => {
  if (Array.isArray(user?.floors) && user.floors.length) {
    return user.floors
      .map((floor) => String(floor ?? "").trim())
      .filter(Boolean)
      .join(",");
  }
  return String(user?.floor ?? "").trim();
};

const formatUserRow = (user) => [
  user?.employee_id ?? "",
  user?.name ?? "",
  user?.email ?? "",
  ROLE_NAMES[user?.role_id] ?? "",
  formatFloors(user),
  primaryCardNumber(user),
  secondaryCardNumber(user),
];

// Formats users into RFC-4180 CSV compatible with parseUserCsv for re-import.
export const formatUsersCsv = (users) => {
  const list = Array.isArray(users) ? users : [];
  const lines = [CSV_HEADERS.join(","), ...list.map((user) => formatUserRow(user).map(escapeCsvField).join(","))];
  return lines.join("\r\n");
};
