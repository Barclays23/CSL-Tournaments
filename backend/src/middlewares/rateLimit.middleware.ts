import { isIP } from "node:net";
import type { Request, RequestHandler } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

/**
 * Render's public ingress sits behind Cloudflare and may append multiple proxy
 * hops to X-Forwarded-For. Prefer Cloudflare's single client-IP header rather
 * than guessing a trust-proxy hop count or trusting caller-controlled XFF data.
 * Fall back to the direct socket address for local/direct requests.
 */
export function getRateLimitKey(request: Request): string {
  const cloudflareClientIp = request.get("cf-connecting-ip")?.trim();
  if (cloudflareClientIp && isIP(cloudflareClientIp)) {
    return ipKeyGenerator(cloudflareClientIp);
  }

  const socketIp = request.socket.remoteAddress;
  return ipKeyGenerator(socketIp && isIP(socketIp) ? socketIp : "unknown");
}

const sharedKeyGenerator = (request: Request): string => getRateLimitKey(request);

export const loginLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: sharedKeyGenerator,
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
  keyGenerator: sharedKeyGenerator,
});

export const registrationLimiter: RequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: sharedKeyGenerator,
  message: { success: false, message: "Too many registration attempts. Try again later.", errorCode: "REGISTRATION_RATE_LIMIT" },
});

export const emailVerificationLimiter: RequestHandler = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: sharedKeyGenerator,
  message: { success: false, message: "Too many verification attempts. Try again later.", errorCode: "VERIFICATION_RATE_LIMIT" },
});

export const resendVerificationLimiter: RequestHandler = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 7,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: sharedKeyGenerator,
  message: { success: false, message: "Too many resend requests. Try again later.", errorCode: "RESEND_RATE_LIMIT" },
});
