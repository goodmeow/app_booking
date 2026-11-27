import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { getPool } from "../../db/pool.js";
import { update as updateController } from "../../features/events/event.controller.js";
import {
  addAttendee,
  cancelEvent,
  deleteAttendee,
  listEvents,
  MAX_BOOKING_PARTICIPANTS,
  MAX_BOOKING_ROOMS,
  updateEvents,
} from "../../features/events/event.service.js";
import { available as availableRoomsController } from "../../features/rooms/room.controller.js";
import { getAvailableRooms, getRoom, getRooms } from "../../features/rooms/room.service.js";

const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const EVENT_ID_2 = "22222222-2222-4222-8222-222222222222";
const SERIES_ID = "33333333-3333-4333-8333-333333333333";
const DETAIL_ID = "44444444-4444-4444-8444-444444444444";
const ROOM_F2_ID = "55555555-5555-4555-8555-555555555555";
const ROOM_F3_ID = "66666666-6666-4666-8666-666666666666";
const USER_ID = "77777777-7777-4777-8777-777777777777";
const OTHER_USER_ID = "88888888-8888-4888-8888-888888888888";

const futureStart = new Date(Date.now() + 2 * 3_600_000).toISOString();
const futureEnd = new Date(Date.now() + 3 * 3_600_000).toISOString();
const pastStart = new Date(Date.now() - 2 * 3_600_000).toISOString();
const pastEnd = new Date(Date.now() - 1 * 3_600_000).toISOString();

const employee = { _id: USER_ID, role: "USER", floor: "2" };
const receptionist = { _id: USER_ID, role: "RECEPTIONIST", floor: "2" };
const admin = { _id: USER_ID, role: "ADMIN" };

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

test("PATCH /events/:eventId passes params.eventId to updateEvents", async () => {
  const calls = setupPoolMock((text) => {
    if (text.includes("audience AS")) {
      return { rows: [] };
    }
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
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("FROM tbl_event_details d")) {
      return {
        rows: [{ _id: DETAIL_ID, event_id: EVENT_ID, attendee_email: "room@test", room_id: ROOM_F2_ID }],
      };
    }
    if (text.includes("UPDATE tbl_events")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            subject: "Updated",
            start_at: futureStart,
            end_at: futureEnd,
            organizer: "emp@test",
            description: "-",
            series_id: null,
            occurrence_index: null,
          },
        ],
      };
    }
    return { rows: [] };
  });

  let statusCode = 200;
  let body;
  const req = {
    params: { eventId: EVENT_ID },
    body: { subject: "Updated" },
    auth: employee,
    io: null,
  };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
    },
  };

  await updateController(req, res, (err) => {
    throw err;
  });

  assert.equal(statusCode, 200);
  assert.equal(body[0].id, EVENT_ID);
  assert.ok(calls.some((call) => call.text.includes("is_attendee") && call.values[0] === EVENT_ID));
});

test("updateEvents enforces MAX_BOOKING_PARTICIPANTS and MAX_BOOKING_ROOMS", async () => {
  setupPoolMock((text) => {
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
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("FROM tbl_users") && text.includes("lower(email) = ANY")) {
      const emails = Array.from({ length: MAX_BOOKING_ROOMS + 1 }, (_, index) => ({
        _id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        email: `room${index}@test`,
        type: "room",
      }));
      return { rows: emails };
    }
    return { rows: [] };
  });

  const tooManyAttendees = Array.from({ length: MAX_BOOKING_PARTICIPANTS + 1 }, (_, index) => ({
    attendee_email: `user${index}@test`,
  }));
  await assert.rejects(
    updateEvents({ id: EVENT_ID, attendees: tooManyAttendees }, employee),
    (error) => error.status === 400 && error.code === "TOO_MANY_PARTICIPANTS",
  );

  const tooManyRooms = Array.from({ length: MAX_BOOKING_ROOMS + 1 }, (_, index) => ({
    attendee_email: `room${index}@test`,
  }));
  await assert.rejects(
    updateEvents({ id: EVENT_ID, attendees: tooManyRooms }, employee),
    (error) => error.status === 400 && error.code === "TOO_MANY_ROOMS",
  );
});

test("addAttendee enforces MAX_BOOKING_PARTICIPANTS and MAX_BOOKING_ROOMS", async () => {
  let existingRows = [];
  let accountType = "employee";

  setupPoolMock((text) => {
    if (text.includes("FROM tbl_events e") && text.includes("is_attendee")) {
      return {
        rows: [{ _id: EVENT_ID, organizer_id: USER_ID, booked_by: null, room_floors: ["2"] }],
      };
    }
    if (text.includes("FROM tbl_users") && text.includes("lower(email) = ANY")) {
      return {
        rows: [{ _id: OTHER_USER_ID, email: "new@test", type: accountType }],
      };
    }
    if (text.includes("FROM tbl_users") && text.includes("type = 'room'")) {
      return { rows: [{ _id: OTHER_USER_ID, name: "Room", floor: "2" }] };
    }
    if (text.includes("FROM tbl_event_details d")) {
      return { rows: existingRows };
    }
    return { rows: [] };
  });

  existingRows = Array.from({ length: MAX_BOOKING_PARTICIPANTS }, (_, index) => ({
    _id: `d-${index}`,
    room_id: null,
  }));
  accountType = "employee";
  await assert.rejects(
    addAttendee({ event_id: EVENT_ID, attendee_email: "new@test" }, employee),
    (error) => error.status === 400 && error.code === "TOO_MANY_PARTICIPANTS",
  );

  existingRows = Array.from({ length: MAX_BOOKING_ROOMS }, (_, index) => ({
    _id: `r-${index}`,
    room_id: ROOM_F2_ID,
  }));
  accountType = "room";
  await assert.rejects(
    addAttendee({ event_id: EVENT_ID, attendee_email: "new@test" }, employee),
    (error) => error.status === 400 && error.code === "TOO_MANY_ROOMS",
  );
});

test("receptionist cannot update or cancel a series when another occurrence is on another floor", async () => {
  setupPoolMock((text) => {
    if (text.includes("FROM tbl_events e") && text.includes("is_attendee")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            organizer_id: OTHER_USER_ID,
            booked_by: null,
            subject: "Series",
            description: "-",
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: SERIES_ID,
            room_floors: ["2"],
          },
        ],
      };
    }
    if (text.includes("FROM tbl_event_details d")) {
      return {
        rows: [{ _id: DETAIL_ID, event_id: EVENT_ID, attendee_email: "r2@test", room_id: ROOM_F2_ID }],
      };
    }
    if (text.includes("FROM tbl_users") && text.includes("type = 'room'")) {
      return { rows: [{ _id: ROOM_F2_ID, name: "Room 2", floor: "2" }] };
    }
    if (text.includes("FROM tbl_events e, pivot p")) {
      return {
        rows: [
          {
            _id: EVENT_ID,
            organizer_id: OTHER_USER_ID,
            booked_by: null,
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: SERIES_ID,
            room_floors: ["2"],
          },
          {
            _id: EVENT_ID_2,
            organizer_id: OTHER_USER_ID,
            booked_by: null,
            start_at: futureStart,
            end_at: futureEnd,
            timezone: "Asia/Jakarta",
            series_id: SERIES_ID,
            room_floors: ["3"],
          },
        ],
      };
    }
    return { rows: [] };
  });

  await assert.rejects(
    updateEvents({ id: EVENT_ID, scope: "series", subject: "Moved" }, receptionist),
    (error) => error.status === 403 && error.code === "FORBIDDEN",
  );

  await assert.rejects(
    cancelEvent(EVENT_ID, "following", receptionist),
    (error) => error.status === 403 && error.code === "FORBIDDEN",
  );
});

test("deleteAttendee allows receptionist on matching floor and blocks room detail deletion", async () => {
  const calls = setupPoolMock((text) => {
    if (text.includes("FROM tbl_event_details d") && text.includes("JOIN tbl_events e")) {
      return {
        rows: [{ _id: EVENT_ID, organizer_id: OTHER_USER_ID, booked_by: null, room_floors: ["2"] }],
      };
    }
    if (text.includes("DELETE FROM tbl_event_details")) {
      return { rows: [] };
    }
    return { rows: [] };
  });

  await assert.rejects(
    deleteAttendee(DETAIL_ID, receptionist),
    (error) => error.status === 404 && error.code === "NOT_FOUND",
  );

  const selectQuery = calls.find((call) => call.text.includes("FROM tbl_event_details d"));
  assert.ok(selectQuery.text.includes("room_floors"));
  const deleteQuery = calls.find((call) => call.text.includes("DELETE FROM tbl_event_details"));
  assert.ok(deleteQuery.text.includes("room_id IS NULL"));
});

test("updateEvents rejects START_IN_PAST for non-admin and findEventAccess excludes cancelled events", async () => {
  const calls = setupPoolMock((text) => {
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
            room_floors: ["2"],
          },
        ],
      };
    }
    return { rows: [] };
  });

  await assert.rejects(
    updateEvents({ id: EVENT_ID, start: pastStart, end: pastEnd }, employee),
    (error) => error.status === 400 && error.code === "START_IN_PAST",
  );

  const accessQuery = calls.find((call) => call.text.includes("is_attendee"));
  assert.ok(accessQuery.text.includes("e.is_cancel IS NOT TRUE"));
});

test("rooms service and listEvents enforce floor isolation for non-admins", async () => {
  const room2 = { _id: ROOM_F2_ID, name: "Room F2", email: "r2@test", type: "room", floor: "2" };
  const room3 = { _id: ROOM_F3_ID, name: "Room F3", email: "r3@test", type: "room", floor: "3" };

  setupPoolMock((text, values) => {
    if (text.includes("FROM tbl_users u") && text.includes("u.type = 'room'") && text.includes("u._id = $1")) {
      return { rows: [room3] };
    }
    if (text.includes("FROM tbl_users u") && text.includes("u.type = 'room'") && text.includes("NOT EXISTS")) {
      return { rows: [room2, room3] };
    }
    if (text.includes("FROM tbl_users u") && text.includes("u.type = 'room'")) {
      return { rows: [room2, room3] };
    }
    if (text.includes("FROM tbl_users") && text.includes("type = 'room'") && values[0] === "r3@test") {
      return { rows: [room3] };
    }
    if (text.includes("FROM tbl_users") && text.includes("type = 'room'") && Array.isArray(values[0])) {
      return { rows: [room3] };
    }
    return { rows: [] };
  });

  const visibleRooms = await getRooms({}, employee);
  assert.deepEqual(
    visibleRooms.map((room) => room._id),
    [ROOM_F2_ID],
  );
  assert.equal((await getRooms({}, admin)).length, 2);

  await assert.rejects(getRoom(ROOM_F3_ID, employee), (error) => error.status === 404);
  assert.equal((await getRoom(ROOM_F3_ID, admin))._id, ROOM_F3_ID);

  const available = await getAvailableRooms({ start_dates: futureStart, end_dates: futureEnd }, employee);
  assert.deepEqual(
    available.map((room) => room._id),
    [ROOM_F2_ID],
  );

  let controllerPayload;
  await availableRoomsController(
    { query: { start_dates: futureStart, end_dates: futureEnd }, auth: employee },
    { json: (payload) => (controllerPayload = payload) },
    (err) => {
      throw err;
    },
  );
  assert.deepEqual(
    controllerPayload.map((room) => room._id),
    [ROOM_F2_ID],
  );

  await assert.rejects(
    listEvents({ rooms: "r3@test", start: "20261127", end: "20261127" }, employee),
    (error) => error.status === 403 && error.code === "FLOOR_RESTRICTED",
  );

  await assert.rejects(
    listEvents({ rooms: "r3@test", start: "20261127", end: "20261127" }, { _id: USER_ID, role: "USER" }),
    (error) => error.status === 403 && error.code === "FLOOR_REQUIRED",
  );
});
