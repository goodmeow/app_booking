import express from "express";
import { doorOpen, signin, signout, signup } from "./auth.controller.js";
import { requireSignin } from "../../security/auth.middleware.js";
import { failedLoginRateLimits, fixedWindowRateLimit, SHORT_WINDOW_MS } from "../../security/rate-limit.middleware.js";

const router = express.Router();

// Each limiter owns its scope: the scope is part of the shared bucket key.
router.post("/signin", ...failedLoginRateLimits({ scope: "auth:signin" }), signin);
router.post("/signup", fixedWindowRateLimit({ scope: "auth:signup", windowMs: 60 * 60_000, max: 5 }), signup);
router.get("/signout", signout);

const doorOpenLimit = fixedWindowRateLimit({ scope: "auth:door-open", windowMs: SHORT_WINDOW_MS, max: 60 });
export const doorRoute = [requireSignin, doorOpenLimit, doorOpen];
export default router;
