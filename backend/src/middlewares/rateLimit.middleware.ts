import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";

export const loginLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Try again later.",
    errorCode: "LOGIN_RATE_LIMIT",
  },
});

export const uploadLimiter: RequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

export const registrationLimiter: RequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many registration attempts. Try again later.", errorCode: "REGISTRATION_RATE_LIMIT" },
});

export const emailVerificationLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many verification attempts. Try again later.", errorCode: "VERIFICATION_RATE_LIMIT" },
});

export const resendVerificationLimiter: RequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many resend requests. Try again later.", errorCode: "RESEND_RATE_LIMIT" },
});
