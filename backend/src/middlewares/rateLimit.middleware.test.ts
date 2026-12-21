import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "express";
import { getRateLimitKey } from "./rateLimit.middleware.js";

function fakeRequest(options: {
  cloudflareIp?: string;
  forwardedFor?: string;
  remoteAddress?: string;
}): Request {
  const headers: Record<string, string> = {};
  if (options.cloudflareIp !== undefined) headers["cf-connecting-ip"] = options.cloudflareIp;
  if (options.forwardedFor !== undefined) headers["x-forwarded-for"] = options.forwardedFor;

  return {
    get: (name: string) => headers[name.toLowerCase()],
    socket: { remoteAddress: options.remoteAddress ?? "127.0.0.1" },
  } as unknown as Request;
}

test("rate-limit key uses the valid Cloudflare client IP instead of a forwarded-for chain", () => {
  const request = fakeRequest({
    cloudflareIp: "203.0.113.25",
    forwardedFor: "198.51.100.99, 198.51.100.100",
    remoteAddress: "10.0.0.8",
  });
  assert.equal(getRateLimitKey(request), "203.0.113.25");
});

test("rate-limit key ignores an invalid Cloudflare header and uses the socket IP", () => {
  const request = fakeRequest({
    cloudflareIp: "not-an-ip",
    forwardedFor: "198.51.100.99",
    remoteAddress: "192.0.2.40",
  });
  assert.equal(getRateLimitKey(request), "192.0.2.40");
});

test("rate-limit key uses the socket IP when the Cloudflare header is absent", () => {
  const request = fakeRequest({
    forwardedFor: "198.51.100.99",
    remoteAddress: "192.0.2.50",
  });
  assert.equal(getRateLimitKey(request), "192.0.2.50");
});
