import assert from "node:assert/strict";
import { test } from "node:test";
import config from "../../../config/config.js";
import { doorRoute } from "../../features/auth/auth.routes.js";
import kioskRouter from "../../features/kiosk/kiosk.routes.js";
import { completeKioskEvent } from "../../features/kiosk/kiosk.service.js";
import { onJoinRoom } from "../../socket/controllers/event.socket.js";
import { assertSocketPrincipalAllowed } from "../../socket/webSocket.js";

const makeSocket = (principal) => {
  const joined = [];
  return {
    principal,
    joined,
    async join(roomName) {
      joined.push(roomName);
    },
  };
};

test("assertSocketPrincipalAllowed rejects non-kiosk users with mustChangePassword", () => {
  assert.throws(
    () => assertSocketPrincipalAllowed({ _id: "u1", role: "USER", mustChangePassword: true }),
    /Password change required/,
  );
  assert.deepEqual(assertSocketPrincipalAllowed({ _id: "u1", role: "USER", mustChangePassword: false }), {
    _id: "u1",
    role: "USER",
    mustChangePassword: false,
  });
  assert.deepEqual(assertSocketPrincipalAllowed({ kind: "kiosk", roomId: "r1", mustChangePassword: true }), {
    kind: "kiosk",
    roomId: "r1",
    mustChangePassword: true,
  });
});

test("onJoinRoom enforces calendar menu access and floor restrictions for non-kiosk principals", async () => {
  const room = { _id: "room-1", name: "Alpha", email: "alpha@example.test", floor: "3" };
  const baseDeps = {
    findActiveRoom: async () => room,
    findRoomFloors: async () => [room],
    floorRestriction: true,
  };

  await assert.rejects(
    () =>
      onJoinRoom(makeSocket({ _id: "u1", role: "USER", floors: ["3"] }), "room-1", {
        ...baseDeps,
        roleAllowsMenu: async () => false,
      }),
    /Calendar access required/,
  );

  await assert.rejects(
    () =>
      onJoinRoom(makeSocket({ _id: "u1", role: "USER", floors: ["2"] }), "room-1", {
        ...baseDeps,
        roleAllowsMenu: async () => true,
      }),
    /outside your allowed floors/,
  );

  const allowedSocket = makeSocket({ _id: "u1", role: "USER", floors: ["3"] });
  const joinedRoom = await onJoinRoom(allowedSocket, "room-1", {
    ...baseDeps,
    roleAllowsMenu: async () => true,
  });
  assert.equal(joinedRoom._id, "room-1");
  assert.deepEqual(allowedSocket.joined, ["room:room-1"]);

  const adminSocket = makeSocket({ _id: "a1", role: "ADMIN", floors: ["1"] });
  await onJoinRoom(adminSocket, "room-1", {
    ...baseDeps,
    roleAllowsMenu: async () => true,
  });
  assert.deepEqual(adminSocket.joined, ["room:room-1"]);
});

test("completeKioskEvent requires card_number and gates title on showSubject", async () => {
  const eventId = "11111111-1111-4111-8111-111111111111";
  const nowMs = Date.parse("2026-11-27T10:15:00.000Z");
  const mockTx = async (fn) => fn({ query: async () => ({ rows: [] }) });

  await assert.rejects(
    () =>
      completeKioskEvent(
        { event_id: eventId },
        { _id: "r1", device: { showSubject: true } },
        { withTransaction: mockTx },
      ),
    (err) => err.code === "INVALID_KIOSK_ACTION",
  );

  const baseDeps = {
    withTransaction: mockTx,
    now: () => nowMs,
    kioskActionContext: async ({ cardNumber }) => {
      assert.equal(cardNumber, "CARD-123");
      return {
        checked_in: "2026-11-27T10:00:00.000Z",
        start_at: "2026-11-27T10:00:00.000Z",
        end_at: "2026-11-27T11:00:00.000Z",
        subject: "Confidential Review",
      };
    },
    finishEventNow: async () => ({ end_at: "2026-11-27T10:15:00.000Z" }),
  };

  const hiddenResult = await completeKioskEvent(
    { event_id: eventId, card_number: " CARD-123 " },
    { _id: "r1", device: { showSubject: false } },
    baseDeps,
  );
  assert.equal(hiddenResult.title, null);

  const visibleResult = await completeKioskEvent(
    { event_id: eventId, card_number: "CARD-123" },
    { _id: "r1", device: { showSubject: true } },
    baseDeps,
  );
  assert.equal(visibleResult.title, "Confidential Review");
});

test("doorRoute and kiosk check-in/early-finish routes attach rate limit middleware", () => {
  assert.equal(doorRoute.length, 3);

  const routeStack = (path, method) =>
    kioskRouter.stack.find((layer) => layer.route?.path === path && layer.route.methods[method])?.route.stack || [];

  assert.equal(routeStack("/events/check-in", "put").length, 2);
  assert.equal(routeStack("/events/early-finish", "put").length, 2);
});

test("config exports host property", () => {
  assert.equal(Object.hasOwn(config, "host"), true);
});
