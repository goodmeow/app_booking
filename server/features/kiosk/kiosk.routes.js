import express from "express";
import { menuAccess, requireSignin } from "../../security/auth.middleware.js";
import { failedLoginRateLimits, fixedWindowRateLimit, SHORT_WINDOW_MS } from "../../security/rate-limit.middleware.js";
import { requireKiosk } from "../../security/kiosk-auth.middleware.js";
import {
  bookSlot,
  checkIn,
  completeEvent,
  context,
  deprovision,
  devices,
  doorOpen,
  earlyFinish,
  extendEvent,
  instantBooking,
  refresh,
  revokeDevice,
  schedule,
  signin,
  updateDeviceCapabilities,
} from "./kiosk.controller.js";

const router = express.Router();

// Per-action limits: routine kiosk actions are generous, creating a booking is tighter.
const kioskLimit = (action, max) => fixedWindowRateLimit({ scope: `kiosk:${action}`, windowMs: SHORT_WINDOW_MS, max });
const refreshLimit = fixedWindowRateLimit({
  scope: "kiosk:refresh",
  windowMs: SHORT_WINDOW_MS,
  max: 60,
  skipSuccessfulRequests: true,
});
router.post("/auth", ...failedLoginRateLimits({ scope: "kiosk:auth" }), signin);
router.post("/refresh", refreshLimit, refresh);
router.get("/devices", requireSignin, menuAccess("devices"), devices);
router.patch("/devices/:deviceId/capabilities", requireSignin, menuAccess("devices"), updateDeviceCapabilities);
router.delete("/devices/:deviceId", requireSignin, menuAccess("devices"), revokeDevice);
router.use(requireKiosk);
router.get("/context", context);
router.get("/schedule", schedule);
router.delete("/device", deprovision);
router.post("/door-open", kioskLimit("door-open", 60), doorOpen);
router.put("/events/check-in", kioskLimit("check-in", 60), checkIn);
router.post("/events/extend", kioskLimit("extend-event", 60), extendEvent);
router.post("/events/complete", kioskLimit("complete-event", 60), completeEvent);
router.post("/events/instant", kioskLimit("instant-booking", 30), instantBooking);
// Scheduled booking for today from the kiosk (pick start and end times).
router.post("/events/book", kioskLimit("book-slot", 30), bookSlot);
router.put("/events/early-finish", kioskLimit("early-finish", 60), earlyFinish);

export default router;
