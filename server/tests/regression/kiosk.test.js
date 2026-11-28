import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
  apiRequest,
  queryParityDatabase,
  resetParityDatabase,
  startServer,
  stopServer,
  targets,
} from "../parity/harness.js";
import { bearer, identities } from "../parity/fixtures.js";

let server;
let kioskToken;
let kioskRefreshToken;
let kioskDevice;

before(async () => {
  await resetParityDatabase();
  server = await startServer(targets.reconstructed);
});

after(async () => stopServer(server));

const kioskHeaders = () => ({ Authorization: `Bearer ${kioskToken}`, "Content-Type": "application/json" });

const createMeeting = async ({ room, subject, start, end, door_access }) =>
  apiRequest(targets.reconstructed, "/api/events", {
    method: "POST",
    headers: bearer("admin"),
    body: JSON.stringify([
      {
        organizer: identities.admin.email,
        subject,
        description: "private",
        start_date: start,
        end_date: end,
        ...(door_access ? { door_access } : {}),
        attendee_email: identities.admin.email,
      },
      {
        organizer: identities.admin.email,
        subject,
        description: "private",
        start_date: start,
        end_date: end,
        ...(door_access ? { door_access } : {}),
        attendee_email: room,
      },
    ]),
  });

test("room credentials create an isolated kiosk session", async () => {
  const invalid = await apiRequest(targets.reconstructed, "/api/kiosk/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: identities.room.email, password: "wrong-password" }),
  });
  assert.equal(invalid.status, 401);

  const authenticated = await apiRequest(targets.reconstructed, "/api/kiosk/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: identities.room.email,
      password: "RoomTablet123!",
      deviceName: "Room One Test Tablet",
    }),
  });
  assert.equal(authenticated.status, 200);
  assert.ok(authenticated.body.token);
  assert.ok(authenticated.body.refreshToken);
  assert.equal(authenticated.body.device.name, "Room One Test Tablet");
  assert.equal(authenticated.body.room._id, identities.room._id);
  assert.equal(Object.hasOwn(authenticated.body.room, "password"), false);
  kioskToken = authenticated.body.token;
  kioskRefreshToken = authenticated.body.refreshToken;
  kioskDevice = authenticated.body.device;

  const employeeToken = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: bearer("admin") });
  assert.equal(employeeToken.status, 401);
  const webEndpoint = await apiRequest(targets.reconstructed, "/api/events?start=20300101&end=20300131", {
    headers: kioskHeaders(),
  });
  assert.equal(webEndpoint.status, 401);
});

test("a room can only have one active tablet at a time", async () => {
  const second = await apiRequest(targets.reconstructed, "/api/kiosk/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: identities.room.email, password: "RoomTablet123!", deviceName: "Second Tablet" }),
  });
  assert.equal(second.status, 409);
  assert.equal(second.body.code, "ROOM_ALREADY_PAIRED");
});

test("concurrent pairing cannot create two active tablets for one room", async () => {
  const created = await apiRequest(targets.reconstructed, "/api/rooms", {
    method: "POST",
    headers: bearer("admin"),
    body: JSON.stringify({
      name: "Concurrent Pairing Room",
      email: "concurrent-pairing@room.test",
      floor: "9",
      password: "RoomTablet123!",
    }),
  });
  assert.equal(created.status, 201);

  const attempt = () =>
    apiRequest(targets.reconstructed, "/api/kiosk/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "concurrent-pairing@room.test",
        password: "RoomTablet123!",
        deviceName: "Concurrent Tablet",
      }),
    });
  const results = await Promise.all([attempt(), attempt()]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(results.find((result) => result.status === 409).body.code, "ROOM_ALREADY_PAIRED");
});

test("kiosk door reserves available rooms for master cards and rejects unknown cards", async () => {
  const attempt = (card_number) =>
    apiRequest(targets.reconstructed, "/api/kiosk/door-open", {
      method: "POST",
      headers: kioskHeaders(),
      body: JSON.stringify({ card_number }),
    });

  const master = await attempt("TEST-MASTER-CARD");
  assert.equal(master.status, 200);
  assert.equal(master.body.message, "Door opened");

  const employee = await attempt("TEST-USER-CARD");
  assert.equal(employee.status, 403);
  assert.equal(employee.body.error, "Door is reserved for master cards when the room is available");

  const unknown = await attempt("UNKNOWN-CARD");
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.code, "INVALID_CARD");

  const missing = await apiRequest(targets.reconstructed, "/api/kiosk/door-open", {
    method: "POST",
    headers: kioskHeaders(),
    body: JSON.stringify({}),
  });
  assert.equal(missing.status, 400);

  const employeeSession = await apiRequest(targets.reconstructed, "/api/kiosk/door-open", {
    method: "POST",
    headers: bearer("admin"),
    body: JSON.stringify({ card_number: "TEST-MASTER-CARD" }),
  });
  assert.equal(employeeSession.status, 401);
});

test("kiosk door enforces per-meeting door_access while a meeting is running", async () => {
  const now = Date.now();
  const created = await createMeeting({
    room: identities.room.email,
    subject: "Door window meeting",
    start: new Date(now - 5 * 60_000).toISOString(),
    end: new Date(now + 25 * 60_000).toISOString(),
  });
  assert.equal(created.status, 200);
  const eventId = created.body[0].id;

  const attempt = (card_number) =>
    apiRequest(targets.reconstructed, "/api/kiosk/door-open", {
      method: "POST",
      headers: kioskHeaders(),
      body: JSON.stringify({ card_number }),
    });

  // Default door_access is 'any': master, organizer, and any active employee may open.
  assert.equal((await attempt("TEST-MASTER-CARD")).status, 200);
  assert.equal((await attempt("TEST-ADMIN-CARD")).status, 200);
  assert.equal((await attempt("TEST-USER-CARD")).status, 200);

  // Switching the meeting to 'invited' restricts the door to organizer/attendees and master cards.
  const restricted = await apiRequest(targets.reconstructed, `/api/events/${eventId}`, {
    method: "PATCH",
    headers: bearer("admin"),
    body: JSON.stringify({ door_access: "invited" }),
  });
  assert.equal(restricted.status, 200);
  assert.equal((await attempt("TEST-MASTER-CARD")).status, 200);
  assert.equal((await attempt("TEST-ADMIN-CARD")).status, 200);

  const outsider = await attempt("TEST-USER-CARD");
  assert.equal(outsider.status, 403);
  assert.equal(outsider.body.error, "Card is not authorized for this meeting");

  const cancelled = await apiRequest(targets.reconstructed, `/api/events/delete?event_id=${eventId}`, {
    method: "PUT",
    headers: bearer("admin"),
    body: JSON.stringify({ scope: "occurrence" }),
  });
  assert.equal(cancelled.status, 200);

  // With the room available again, only master cards may unlock the door.
  assert.equal((await attempt("TEST-MASTER-CARD")).status, 200);
  const employeeWhenAvailable = await attempt("TEST-USER-CARD");
  assert.equal(employeeWhenAvailable.status, 403);
  assert.equal(employeeWhenAvailable.body.error, "Door is reserved for master cards when the room is available");
});

test("kiosk refresh tolerates one lost response then rejects replay", async () => {
  const previousToken = kioskToken;
  const previousRefresh = kioskRefreshToken;
  const refreshPrevious = () =>
    apiRequest(targets.reconstructed, "/api/kiosk/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: previousRefresh }),
    });
  const [refreshed, concurrentRetry] = await Promise.all([refreshPrevious(), refreshPrevious()]);
  assert.equal(refreshed.status, 200);
  assert.equal(concurrentRetry.status, 200);
  assert.equal(concurrentRetry.body.refreshToken, refreshed.body.refreshToken);
  assert.notEqual(refreshed.body.token, previousToken);
  assert.notEqual(refreshed.body.refreshToken, previousRefresh);
  kioskToken = refreshed.body.token;
  kioskRefreshToken = refreshed.body.refreshToken;

  const staleAccess = await apiRequest(targets.reconstructed, "/api/kiosk/context", {
    headers: { Authorization: `Bearer ${previousToken}` },
  });
  assert.equal(staleAccess.status, 401);
  const retry = await refreshPrevious();
  assert.equal(retry.status, 200);
  assert.equal(retry.body.refreshToken, kioskRefreshToken);
  kioskToken = retry.body.token;
  kioskRefreshToken = retry.body.refreshToken;

  const advanced = await apiRequest(targets.reconstructed, "/api/kiosk/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: kioskRefreshToken }),
  });
  assert.equal(advanced.status, 200);
  kioskToken = advanced.body.token;
  kioskRefreshToken = advanced.body.refreshToken;

  const replay = await apiRequest(targets.reconstructed, "/api/kiosk/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: previousRefresh }),
  });
  assert.equal(replay.status, 401);
});

test("administrators manage capabilities and revoke individual kiosk devices", async () => {
  const denied = await apiRequest(targets.reconstructed, "/api/kiosk/devices", { headers: bearer("user") });
  assert.equal(denied.status, 403);
  const listed = await apiRequest(targets.reconstructed, "/api/kiosk/devices", { headers: bearer("admin") });
  assert.equal(listed.status, 200);
  const current = listed.body.find((device) => device.id === kioskDevice.id);
  assert.equal(current.status, "active");
  assert.equal(current.nfcEnabled, false);
  // Migration 010 enables the LED by default for active devices.
  assert.equal(current.ledEnabled, true);
  // Migration 011: the meeting title is shown by default; an admin can hide it.
  assert.equal(current.showSubject, true);
  // Migration 029: both booking actions are offered by default.
  assert.equal(current.instantEnabled, true);
  assert.equal(current.scheduleEnabled, true);
  assert.equal(Object.hasOwn(current, "refreshTokenHash"), false);

  const capabilityDenied = await apiRequest(
    targets.reconstructed,
    `/api/kiosk/devices/${kioskDevice.id}/capabilities`,
    {
      method: "PATCH",
      headers: bearer("user"),
      body: JSON.stringify({ nfcEnabled: true }),
    },
  );
  assert.equal(capabilityDenied.status, 403);
  const invalidCapability = await apiRequest(
    targets.reconstructed,
    `/api/kiosk/devices/${kioskDevice.id}/capabilities`,
    {
      method: "PATCH",
      headers: bearer("admin"),
      body: JSON.stringify({ ledEnabled: "yes" }),
    },
  );
  assert.equal(invalidCapability.status, 400);
  const invalidActionToggle = await apiRequest(
    targets.reconstructed,
    `/api/kiosk/devices/${kioskDevice.id}/capabilities`,
    {
      method: "PATCH",
      headers: bearer("admin"),
      body: JSON.stringify({ instantEnabled: "yes" }),
    },
  );
  assert.equal(invalidActionToggle.status, 400);
  const capability = await apiRequest(targets.reconstructed, `/api/kiosk/devices/${kioskDevice.id}/capabilities`, {
    method: "PATCH",
    headers: bearer("admin"),
    body: JSON.stringify({ nfcEnabled: true, ledEnabled: true, instantEnabled: false, scheduleEnabled: false }),
  });
  assert.equal(capability.status, 200);
  assert.equal(capability.body.nfcEnabled, true);
  assert.equal(capability.body.ledEnabled, true);
  assert.equal(capability.body.showSubject, true);
  assert.equal(capability.body.instantEnabled, false);
  assert.equal(capability.body.scheduleEnabled, false);
  const capabilityContext = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: kioskHeaders() });
  assert.equal(capabilityContext.status, 200);
  assert.equal(capabilityContext.body.device.nfcEnabled, true);
  assert.equal(capabilityContext.body.device.ledEnabled, true);
  assert.equal(capabilityContext.body.device.showSubject, true);
  assert.equal(capabilityContext.body.device.instantEnabled, false);
  assert.equal(capabilityContext.body.device.scheduleEnabled, false);

  const hideTitle = await apiRequest(targets.reconstructed, `/api/kiosk/devices/${kioskDevice.id}/capabilities`, {
    method: "PATCH",
    headers: bearer("admin"),
    body: JSON.stringify({ showSubject: false }),
  });
  assert.equal(hideTitle.status, 200);
  assert.equal(hideTitle.body.showSubject, false);
  const hiddenContext = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: kioskHeaders() });
  assert.equal(hiddenContext.body.device.showSubject, false);
  // Restore the defaults so later tests still see the title and both actions.
  const restoreTitle = await apiRequest(targets.reconstructed, `/api/kiosk/devices/${kioskDevice.id}/capabilities`, {
    method: "PATCH",
    headers: bearer("admin"),
    body: JSON.stringify({ showSubject: true, instantEnabled: true, scheduleEnabled: true }),
  });
  assert.equal(restoreTitle.status, 200);
  assert.equal(restoreTitle.body.showSubject, true);
  assert.equal(restoreTitle.body.instantEnabled, true);
  assert.equal(restoreTitle.body.scheduleEnabled, true);

  // The second room is used to test device revocation without disturbing the
  // room-one device that later tests still use.
  const replacement = await apiRequest(targets.reconstructed, "/api/kiosk/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "room-two@room.com", password: "RoomTablet123!", deviceName: "Replacement Tablet" }),
  });
  assert.equal(replacement.status, 200);
  const revoked = await apiRequest(targets.reconstructed, `/api/kiosk/devices/${replacement.body.device.id}`, {
    method: "DELETE",
    headers: bearer("admin"),
  });
  assert.equal(revoked.status, 200);
  const rejectedAccess = await apiRequest(targets.reconstructed, "/api/kiosk/context", {
    headers: { Authorization: `Bearer ${replacement.body.token}` },
  });
  assert.equal(rejectedAccess.status, 401);

  const rePaired = await apiRequest(targets.reconstructed, "/api/kiosk/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "room-two@room.com", password: "RoomTablet123!", deviceName: "Replacement Tablet" }),
  });
  assert.equal(rePaired.status, 200);
  await apiRequest(targets.reconstructed, `/api/kiosk/devices/${rePaired.body.device.id}`, {
    method: "DELETE",
    headers: bearer("admin"),
  });
  const rejectedRefresh = await apiRequest(targets.reconstructed, "/api/kiosk/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: replacement.body.refreshToken }),
  });
  assert.equal(rejectedRefresh.status, 401);
});

test("kiosk context and schedule are bound to one room with a safe projection", async () => {
  const roomTwoEvent = await createMeeting({
    room: "room-two@room.com",
    subject: "Private room two meeting",
    start: "2030-01-15T03:00:00.000Z",
    end: "2030-01-15T04:00:00.000Z",
  });
  assert.equal(roomTwoEvent.status, 200);

  const context = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: kioskHeaders() });
  assert.equal(context.status, 200);
  assert.equal(context.body.room._id, identities.room._id);
  assert.equal(context.body.settings.timeOfEventStartSoon, 10);
  assert.equal(Object.hasOwn(context.body.settings, "backup_path"), false);

  const schedule = await apiRequest(
    targets.reconstructed,
    "/api/kiosk/schedule?start=20300101&end=20300131&rooms=room-two%40room.com",
    { headers: kioskHeaders() },
  );
  assert.equal(schedule.status, 200);
  assert.ok(schedule.body.some((event) => event.id === "60000000-0000-4000-8000-000000000001"));
  assert.equal(
    schedule.body.some((event) => event.id === roomTwoEvent.body[0].id),
    false,
  );
  for (const event of schedule.body) {
    assert.deepEqual(Object.keys(event).sort(), [
      "canCheckIn",
      "canFinish",
      "checkedIn",
      "checkedInAt",
      "end",
      "id",
      "organizerFirstName",
      "organizerName",
      "start",
      "subject",
      "timezone",
      "title",
    ]);
    assert.equal(event.title.includes("Private"), false);
  }
  const seededRoomOneEvent = schedule.body.find((event) => event.id === "60000000-0000-4000-8000-000000000001");
  // Device default: the title is shown, as set by the database seed.
  assert.equal(seededRoomOneEvent.subject, "Test Meeting");
  assert.ok(seededRoomOneEvent.organizerName);

  // Admin menyembunyikan judul: schedule memasok null, personalisasi hilang.
  const hideTitles = await apiRequest(targets.reconstructed, `/api/kiosk/devices/${kioskDevice.id}/capabilities`, {
    method: "PATCH",
    headers: bearer("admin"),
    body: JSON.stringify({ showSubject: false }),
  });
  assert.equal(hideTitles.status, 200);
  const hiddenSchedule = await apiRequest(
    targets.reconstructed,
    "/api/kiosk/schedule?start=20300101&end=20300131&rooms=room-two%40room.com",
    { headers: kioskHeaders() },
  );
  assert.equal(hiddenSchedule.status, 200);
  for (const event of hiddenSchedule.body) {
    assert.equal(event.subject, null);
    assert.equal(event.organizerName, null);
    // organizerFirstName is still sent so the old display keeps working.
    assert.ok(event.organizerFirstName);
  }

  // Show it again so the device setting returns to the default (shown).
  const showTitles = await apiRequest(targets.reconstructed, `/api/kiosk/devices/${kioskDevice.id}/capabilities`, {
    method: "PATCH",
    headers: bearer("admin"),
    body: JSON.stringify({ showSubject: true }),
  });
  assert.equal(showTitles.status, 200);
});

test("kiosk device status reflects live last-seen", async () => {
  const context = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: kioskHeaders() });
  assert.equal(context.status, 200);

  const online = await apiRequest(targets.reconstructed, "/api/kiosk/devices", { headers: bearer("admin") });
  assert.equal(online.status, 200);
  assert.equal(online.body.find((item) => item.id === kioskDevice.id).online, true);

  await queryParityDatabase(
    `UPDATE tbl_kiosk_devices SET last_seen_at = now() - interval '10 minutes' WHERE _id = '${kioskDevice.id}';`,
  );
  const stale = await apiRequest(targets.reconstructed, "/api/kiosk/devices", { headers: bearer("admin") });
  assert.equal(stale.body.find((item) => item.id === kioskDevice.id).online, false);
});

test("kiosk check-in and early finish require room ownership and an authorized card", async () => {
  const now = Date.now();
  const own = await createMeeting({
    room: identities.room.email,
    subject: "Kiosk active meeting",
    start: new Date(now - 60_000).toISOString(),
    end: new Date(now + 20 * 60_000).toISOString(),
  });
  const other = await createMeeting({
    room: "room-two@room.com",
    subject: "Other room active meeting",
    start: new Date(now - 60_000).toISOString(),
    end: new Date(now + 20 * 60_000).toISOString(),
  });
  assert.equal(own.status, 200);
  assert.equal(other.status, 200);

  const crossRoom = await apiRequest(targets.reconstructed, "/api/kiosk/events/check-in", {
    method: "PUT",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: other.body[0].id, card_number: "TEST-MASTER-CARD" }),
  });
  assert.equal(crossRoom.status, 404);

  const wrongCard = await apiRequest(targets.reconstructed, "/api/kiosk/events/check-in", {
    method: "PUT",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: own.body[0].id, card_number: "UNKNOWN-CARD" }),
  });
  assert.equal(wrongCard.status, 403);

  const checked = await apiRequest(targets.reconstructed, "/api/kiosk/events/check-in", {
    method: "PUT",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: own.body[0].id, card_number: "TEST-MASTER-CARD" }),
  });
  assert.equal(checked.status, 200);

  const finished = await apiRequest(targets.reconstructed, "/api/kiosk/events/early-finish", {
    method: "PUT",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: own.body[0].id, card_number: "TEST-MASTER-CARD" }),
  });
  assert.equal(finished.status, 200);
  assert.equal(
    await queryParityDatabase(
      `SELECT end_date <= now() AT TIME ZONE timezone FROM tbl_events WHERE _id='${own.body[0].id}';`,
    ),
    "t",
  );
});

test("kiosk instant booking starts for an employee card and refuses a second overlap", async () => {
  const unknown = await apiRequest(targets.reconstructed, "/api/kiosk/events/instant", {
    method: "POST",
    headers: kioskHeaders(),
    body: JSON.stringify({ card_number: "UNKNOWN-CARD", minutes: 30 }),
  });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.code, "INVALID_CARD");

  const created = await apiRequest(targets.reconstructed, "/api/kiosk/events/instant", {
    method: "POST",
    headers: kioskHeaders(),
    body: JSON.stringify({ card_number: "TEST-USER-CARD", until_next: true }),
  });
  assert.equal(created.status, 200);
  assert.ok(created.body.id);
  assert.ok(new Date(created.body.end).getTime() > new Date(created.body.start).getTime());
  // An instant booking at the kiosk must count as checked in right away.
  assert.equal(created.body.checkedIn, true);
  assert.equal(
    await queryParityDatabase(`SELECT checked_in IS NOT NULL FROM tbl_events WHERE _id = '${created.body.id}';`),
    "t",
  );

  const status = await apiRequest(targets.reconstructed, "/api/rooms/status", { headers: bearer("admin") });
  assert.equal(status.status, 200);
  assert.equal(status.body.find((room) => room.name === "Test Room One").occupied, true);

  const overlap = await apiRequest(targets.reconstructed, "/api/kiosk/events/instant", {
    method: "POST",
    headers: kioskHeaders(),
    body: JSON.stringify({ card_number: "TEST-USER-CARD", minutes: 30 }),
  });
  assert.equal(overlap.status, 409);
  assert.equal(overlap.body.code, "ROOM_CONFLICT");

  await queryParityDatabase(`DELETE FROM tbl_events WHERE _id = '${created.body.id}';`);
});

test("kiosk extends a running meeting, refuses an overlap, then completes it", async () => {
  const now = Date.now();
  const running = await createMeeting({
    room: identities.room.email,
    subject: "Kiosk extend meeting",
    start: new Date(now).toISOString(),
    end: new Date(now + 30 * 60_000).toISOString(),
  });
  assert.equal(running.status, 200);
  const eventId = running.body[0].id;

  const checked = await apiRequest(targets.reconstructed, "/api/kiosk/events/check-in", {
    method: "PUT",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: eventId, card_number: "TEST-MASTER-CARD" }),
  });
  assert.equal(checked.status, 200);

  const blocker = await createMeeting({
    room: identities.room.email,
    subject: "Kiosk next meeting",
    start: new Date(now + 30 * 60_000).toISOString(),
    end: new Date(now + 60 * 60_000).toISOString(),
  });
  assert.equal(blocker.status, 200);

  const blocked = await apiRequest(targets.reconstructed, "/api/kiosk/events/extend", {
    method: "POST",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: eventId, minutes: 15, card_number: "TEST-MASTER-CARD" }),
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "ROOM_CONFLICT");

  const completed = await apiRequest(targets.reconstructed, "/api/kiosk/events/complete", {
    method: "POST",
    headers: kioskHeaders(),
    body: JSON.stringify({ event_id: eventId }),
  });
  assert.equal(completed.status, 200);

  await queryParityDatabase(`DELETE FROM tbl_events WHERE _id = '${blocker.body[0].id}';`);
});

test("deactivating the bound room revokes an issued kiosk token", async () => {
  try {
    await queryParityDatabase(`UPDATE tbl_users SET is_deleted=true WHERE _id='${identities.room._id}';`);
    const response = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: kioskHeaders() });
    assert.equal(response.status, 401);
  } finally {
    await queryParityDatabase(`UPDATE tbl_users SET is_deleted=false WHERE _id='${identities.room._id}';`);
  }
});

test("changing a room password revokes every paired device", async () => {
  const changed = await apiRequest(targets.reconstructed, "/api/users/change-password", {
    method: "PUT",
    headers: bearer("admin"),
    body: JSON.stringify({
      userId: identities.room._id,
      newPassword: "ChangedRoom123!",
      newPasswordConfirmation: "ChangedRoom123!",
    }),
  });
  assert.equal(changed.status, 200);
  const access = await apiRequest(targets.reconstructed, "/api/kiosk/context", { headers: kioskHeaders() });
  assert.equal(access.status, 401);
  const refresh = await apiRequest(targets.reconstructed, "/api/kiosk/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: kioskRefreshToken }),
  });
  assert.equal(refresh.status, 401);
});
