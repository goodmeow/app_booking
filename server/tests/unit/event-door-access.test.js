import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { getPool } from "../../db/pool.js";
import {
  createPlan,
  normalizeDoorAccess,
  normalizedCreate,
  updateEvents,
  validateDoorAccess,
} from "../../features/events/event.service.js";

const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const DETAIL_ID = "22222222-2222-4222-8222-222222222222";
const ROOM_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";

const futureStart = new Date(Date.now() + 2 * 3_600_000).toISOString();
const futureEnd = new Date(Date.now() + 3 * 3_600_000).toISOString();
const employee = { _id: USER_ID, role: "USER", floor: "2" };

const setupPoolMock = (queryHandler) => {
  const pool = getPool();
  const calls = [];
  const wrapped = async (text, values = []) => {
    calls.push({ text, values });
    return queryHandler(text, values);
  };
  mock.method(pool, "query", wrapped);
  mock.method(pool, "connect", async () => ({
    query: async (text, values = []) => {
      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [], rowCount: 0 };
      }
      return wrapped(text, values);
    },
    release: () => {},
  }));
  return calls;
};

afterEach(() => {
  mock.restoreAll();
});

test("normalizeDoorAccess defaults missing values to any and normalizes casing", () => {
  assert.equal(normalizeDoorAccess(undefined), "any");
  assert.equal(normalizeDoorAccess(null), "any");
  assert.equal(normalizeDoorAccess(""), "any");
  assert.equal(normalizeDoorAccess("  ANY "), "any");
  assert.equal(normalizeDoorAccess("Invited"), "invited");
  assert.equal(normalizeDoorAccess("", "invited"), "invited");
});

test("validateDoorAccess accepts any and invited and rejects other values", () => {
  assert.equal(validateDoorAccess("any"), "any");
  assert.equal(validateDoorAccess("invited"), "invited");
  assert.throws(
    () => validateDoorAccess("master"),
    (error) => error.status === 400 && error.code === "INVALID_DOOR_ACCESS",
  );
  assert.throws(
    () => validateDoorAccess("everyone"),
    (error) => error.status === 400 && error.code === "INVALID_DOOR_ACCESS",
  );
});

test("normalizedCreate defaults doorAccess to any and reads door_access on modern and legacy payloads", () => {
  const modernDefault = normalizedCreate({
    subject: "Standup",
    start: futureStart,
    end: futureEnd,
    roomIds: [ROOM_ID],
  });
  assert.equal(modernDefault.doorAccess, "any");

  const modernInvited = normalizedCreate({
    subject: "Private review",
    start: futureStart,
    end: futureEnd,
    roomIds: [ROOM_ID],
    door_access: "invited",
  });
  assert.equal(modernInvited.doorAccess, "invited");

  const legacyDefault = normalizedCreate([
    {
      subject: "Legacy standup",
      start_date: futureStart,
      end_date: futureEnd,
      attendee_email: "room@example.test",
    },
  ]);
  assert.equal(legacyDefault.doorAccess, "any");

  const legacyInvited = normalizedCreate([
    {
      subject: "Legacy private",
      start_date: futureStart,
      end_date: futureEnd,
      attendee_email: "room@example.test",
      door_access: "invited",
    },
  ]);
  assert.equal(legacyInvited.doorAccess, "invited");
});

test("createPlan rejects invalid door_access on modern and legacy payloads", async () => {
  await assert.rejects(
    createPlan({
      bookingKind: "single",
      subject: "Invalid door mode",
      start: futureStart,
      end: futureEnd,
      roomIds: [ROOM_ID],
      door_access: "open",
    }),
    (error) => error.status === 400 && error.code === "INVALID_DOOR_ACCESS",
  );

  await assert.rejects(
    createPlan([
      {
        subject: "Legacy invalid door mode",
        start_date: futureStart,
        end_date: futureEnd,
        attendee_email: "room@example.test",
        door_access: "restricted",
      },
    ]),
    (error) => error.status === 400 && error.code === "INVALID_DOOR_ACCESS",
  );
});

test("updateEvents updates door_access, preserves existing value when omitted, and rejects invalid values", async () => {
  let storedDoorAccess = "any";
  const calls = setupPoolMock((text) => {
    if (text.includes("FROM tbl_events e, pivot p")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            organizer_id: USER_ID,
            booked_by: null,
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: null,
            door_access: storedDoorAccess,
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("FROM tbl_events e") && text.includes("is_attendee")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            organizer_id: USER_ID,
            booked_by: null,
            subject: "Sync",
            description: "-",
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: null,
            door_access: storedDoorAccess,
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("FROM tbl_event_details d")) {
      return {
        rows: [{ _id: DETAIL_ID, event_id: EVENT_ID, attendee_email: "room@test", room_id: ROOM_ID }],
      };
    }
    if (text.includes("FROM tbl_users") && text.includes("type = 'room'")) {
      return { rows: [{ _id: ROOM_ID, name: "Room 2", floor: "2" }] };
    }
    if (text.includes("UPDATE tbl_events")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            subject: "Sync",
            start_at: futureStart,
            end_at: futureEnd,
            organizer: "emp@test",
            description: "-",
            series_id: null,
            occurrence_index: null,
            door_access: "invited",
          },
        ],
      };
    }
    return { rows: [] };
  });

  const updated = await updateEvents({ id: EVENT_ID, door_access: "invited" }, employee);
  assert.equal(updated[0].door_access, "invited");
  const updateCall = calls.find((call) => call.text.includes("UPDATE tbl_events"));
  assert.equal(updateCall.values[7], "invited");

  calls.length = 0;
  storedDoorAccess = "invited";
  await updateEvents({ id: EVENT_ID, subject: "Renamed" }, employee);
  const preservedCall = calls.find((call) => call.text.includes("UPDATE tbl_events"));
  assert.equal(preservedCall.values[7], null);

  await assert.rejects(
    updateEvents({ id: EVENT_ID, door_access: "invalid" }, employee),
    (error) => error.status === 400 && error.code === "INVALID_DOOR_ACCESS",
  );
});

test("updateEvents preserves per-occurrence door_access on series update when omitted", async (t) => {
  const SERIES_ID = "00000000-0000-4000-8000-000000000099";
  const EVENT_TWO_ID = "00000000-0000-4000-8000-000000000012";
  const calls = [];
  mockQueries(t, (text, values) => {
    calls.push({ text, values });
    if (text.includes("FROM tbl_events e") && text.includes("is_attendee")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            organizer_id: USER_ID,
            booked_by: null,
            subject: "Weekly Sync",
            description: "-",
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: SERIES_ID,
            door_access: "any",
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("WITH pivot AS")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            organizer_id: USER_ID,
            booked_by: null,
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: SERIES_ID,
            occurrence_index: 0,
            door_access: "any",
            room_floors: ["2"],
          },
          {
            _id: EVENT_TWO_ID,
            organizer_id: USER_ID,
            booked_by: null,
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: SERIES_ID,
            occurrence_index: 1,
            door_access: "invited",
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("FROM tbl_event_details d")) {
      return {
        rows: [{ _id: DETAIL_ID, event_id: EVENT_ID, attendee_email: "room@test", room_id: ROOM_ID }],
      };
    }
    if (text.includes("FROM tbl_users") && text.includes("type = 'room'")) {
      return { rows: [{ _id: ROOM_ID, name: "Room 2", floor: "2" }] };
    }
    if (text.includes("UPDATE tbl_events")) {
      const targetId = values[0];
      const existingDoorAccess = targetId === EVENT_TWO_ID ? "invited" : "any";
      return {
        rows: [
          {
            _id: targetId,
            subject: "Weekly Sync Updated",
            start_at: futureStart,
            end_at: futureEnd,
            organizer: "emp@test",
            description: "-",
            series_id: SERIES_ID,
            occurrence_index: targetId === EVENT_TWO_ID ? 1 : 0,
            door_access: values[7] ?? existingDoorAccess,
          },
        ],
      };
    }
    return { rows: [] };
  });

  const updated = await updateEvents({ id: EVENT_ID, scope: "series", subject: "Weekly Sync Updated" }, employee);
  const updateCalls = calls.filter((call) => call.text.includes("UPDATE tbl_events"));
  assert.equal(updateCalls.length, 2);
  assert.equal(updateCalls[0].values[7], null);
  assert.equal(updateCalls[1].values[7], null);
  assert.equal(updated[0].door_access, "any");
  assert.equal(updated[1].door_access, "invited");
});
