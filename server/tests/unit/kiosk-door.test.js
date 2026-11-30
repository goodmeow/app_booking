import assert from "node:assert/strict";
import { test } from "node:test";
import { activeDoorMeeting, authorizeKioskDoor } from "../../features/kiosk/kiosk.service.js";

// A meeting covers the door from its check-in window (start minus early
// minutes) until its end. Outside that window the room is available.
const meeting = (start, end, earlyMinutes = 10, cardAllowed = true, doorAccess = "any") => ({
  _id: "event",
  door_access: doorAccess,
  start_at: start,
  end_at: end,
  early_minutes: earlyMinutes,
  card_allowed: cardAllowed,
});

const room = { _id: "room-1", deviceId: "device-1" };
const runningNow = () => Date.parse("2026-11-04T10:30:00+07:00");

test("an active meeting owns the door for its whole window", () => {
  const row = meeting("2026-11-04T10:00:00+07:00", "2026-11-04T11:00:00+07:00");
  assert.equal(activeDoorMeeting([row], Date.parse("2026-11-04T09:51:00+07:00"))?.card_allowed, true);
  assert.equal(activeDoorMeeting([row], Date.parse("2026-11-04T10:30:00+07:00"))?.card_allowed, true);
});

test("before the check-in window and after the end the room counts as free", () => {
  const row = meeting("2026-11-04T10:00:00+07:00", "2026-11-04T11:00:00+07:00");
  assert.equal(activeDoorMeeting([row], Date.parse("2026-11-04T09:49:00+07:00")), null);
  assert.equal(activeDoorMeeting([row], Date.parse("2026-11-04T11:00:00+07:00")), null);
});

test("the first meeting covering now wins when several are listed", () => {
  const past = meeting("2026-11-04T08:00:00+07:00", "2026-11-04T09:00:00+07:00");
  const current = meeting("2026-11-04T10:00:00+07:00", "2026-11-04T11:00:00+07:00");
  const next = meeting("2026-11-04T13:00:00+07:00", "2026-11-04T14:00:00+07:00");
  const found = activeDoorMeeting([past, current, next], Date.parse("2026-11-04T10:05:00+07:00"));
  assert.equal(found?._id, current._id);
});

test("authorizeKioskDoor rejects missing and unknown cards", async () => {
  await assert.rejects(
    authorizeKioskDoor("   ", room, {
      hasDoorCard: async () => true,
      isMasterCard: async () => false,
      findKioskDoorContext: async () => [],
    }),
    (error) => error.status === 400 && error.code === "INVALID_CARD",
  );

  await assert.rejects(
    authorizeKioskDoor("UNKNOWN", room, {
      hasDoorCard: async () => false,
      isMasterCard: async () => false,
      findKioskDoorContext: async () => [],
    }),
    (error) => error.status === 400 && error.code === "INVALID_CARD",
  );
});

test("authorizeKioskDoor allows only master cards when the room is available", async () => {
  const masterResult = await authorizeKioskDoor("MASTER-1", room, {
    hasDoorCard: async () => true,
    isMasterCard: async () => true,
    findKioskDoorContext: async () => [],
    now: runningNow,
  });
  assert.deepEqual(masterResult, { roomId: "room-1", deviceId: "device-1" });

  await assert.rejects(
    authorizeKioskDoor("EMP-1", room, {
      hasDoorCard: async () => true,
      isMasterCard: async () => false,
      findKioskDoorContext: async () => [],
      now: runningNow,
    }),
    (error) =>
      error.status === 403 &&
      error.code === "DOOR_MASTER_ONLY" &&
      error.refCode === "DR-403-1" &&
      error.message === "Door is reserved for master cards when the room is available",
  );
});

test("authorizeKioskDoor allows any active employee card during an any-access meeting", async () => {
  const activeAny = meeting("2026-11-04T10:00:00+07:00", "2026-11-04T11:00:00+07:00", 10, true, "any");
  const result = await authorizeKioskDoor("EMP-OUTSIDER", room, {
    hasDoorCard: async () => true,
    isMasterCard: async () => false,
    findKioskDoorContext: async () => [activeAny],
    now: runningNow,
  });
  assert.deepEqual(result, { roomId: "room-1", deviceId: "device-1" });
});

test("authorizeKioskDoor enforces invited-only meetings for employees while allowing masters and invitees", async () => {
  const activeInvitedDenied = meeting("2026-11-04T10:00:00+07:00", "2026-11-04T11:00:00+07:00", 10, false, "invited");
  await assert.rejects(
    authorizeKioskDoor("EMP-OUTSIDER", room, {
      hasDoorCard: async () => true,
      isMasterCard: async () => false,
      findKioskDoorContext: async () => [activeInvitedDenied],
      now: runningNow,
    }),
    (error) =>
      error.status === 403 &&
      error.code === "DOOR_INVITED_ONLY" &&
      error.refCode === "DR-403-2" &&
      error.message === "Card is not authorized for this meeting",
  );

  const activeInvitedAllowed = meeting("2026-11-04T10:00:00+07:00", "2026-11-04T11:00:00+07:00", 10, true, "invited");
  const inviteeResult = await authorizeKioskDoor("EMP-INVITED", room, {
    hasDoorCard: async () => true,
    isMasterCard: async () => false,
    findKioskDoorContext: async () => [activeInvitedAllowed],
    now: runningNow,
  });
  assert.deepEqual(inviteeResult, { roomId: "room-1", deviceId: "device-1" });

  const masterResult = await authorizeKioskDoor("MASTER-1", room, {
    hasDoorCard: async () => true,
    isMasterCard: async () => true,
    findKioskDoorContext: async () => [activeInvitedDenied],
    now: runningNow,
  });
  assert.deepEqual(masterResult, { roomId: "room-1", deviceId: "device-1" });
});
