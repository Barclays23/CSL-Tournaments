import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { AppError } from "../shared/errors/appError.js";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/csl-test";
process.env.JWT_SECRET ||= "test-jwt-secret-that-is-at-least-32-characters-long";
process.env.ADMIN_MOBILE ||= "9876543210";

const [{ createAuthenticateMiddleware }, { requireAdmin }, { requireVerifiedEmail }] = await Promise.all([
  import("./authenticate.middleware.js"),
  import("./authorizeAdmin.middleware.js"),
  import("./requireVerifiedEmail.middleware.js"),
]);

const userId = "507f1f77bcf86cd799439011";
const secret = process.env.JWT_SECRET!;

function createRequest(user: {
  _id: string;
  email: string;
  role: "user" | "admin";
  status?: "active" | "blocked";
  emailVerified?: boolean;
  emailVerifiedAt?: Date | null;
}, tokenRole: "user" | "admin" = user.role): Request {
  const token = jwt.sign(
    { role: tokenRole, email: user.email },
    secret,
    { subject: user._id, expiresIn: "1h" },
  );
  return { cookies: { csl_token: token } } as unknown as Request;
}

function createResponseWithCookieCapture(): { response: Response; clearedCookies: string[] } {
  const clearedCookies: string[] = [];
  const response = {
    clearCookie: (name: string) => {
      clearedCookies.push(name);
      return {} as Response;
    },
  } as unknown as Response;
  return { response, clearedCookies };
}

async function invoke(
  middleware: RequestHandler,
  request: Request,
  response: Response = {} as Response,
): Promise<unknown> {
  let nextError: unknown;
  await middleware(request, response, (error?: unknown) => { nextError = error; });
  return nextError;
}

test("active unverified and legacy users authenticate and retain their verification state", async () => {
  const unverifiedUser = {
    _id: userId,
    email: "member@example.com",
    role: "user" as const,
    status: "active" as const,
    emailVerified: false,
    emailVerifiedAt: null,
  };
  const middleware = createAuthenticateMiddleware({
    findUserById: async () => unverifiedUser as never,
  });
  const request = createRequest(unverifiedUser);

  const error = await invoke(middleware, request);

  assert.equal(error, undefined);
  assert.equal(request.user?.id, userId);
  assert.equal(request.user?.emailVerified, false);
});

test("legacy users without verification fields authenticate as unverified", async () => {
  const legacyUser = {
    _id: userId,
    email: "legacy@example.com",
    role: "user" as const,
    status: "active" as const,
  };
  const middleware = createAuthenticateMiddleware({
    findUserById: async () => legacyUser as never,
  });

  const error = await invoke(middleware, createRequest(legacyUser));

  assert.equal(error, undefined);
});

test("authentication rejects blocked accounts with the account-inactive error", async () => {
  const blockedUser = {
    _id: userId,
    email: "blocked@example.com",
    role: "user" as const,
    status: "blocked" as const,
    emailVerified: true,
    emailVerifiedAt: new Date(),
  };
  const middleware = createAuthenticateMiddleware({
    findUserById: async () => blockedUser as never,
  });
  const { response, clearedCookies } = createResponseWithCookieCapture();

  const error = await invoke(middleware, createRequest(blockedUser), response);

  assert.ok(error instanceof AppError);
  assert.equal(error.errorCode, "ACCOUNT_INACTIVE");
  assert.deepEqual(clearedCookies, ["csl_token"]);
});

test("a deleted or missing account is reported as an unavailable saved session", async () => {
  const activeTokenUser = {
    _id: userId,
    email: "member@example.com",
    role: "user" as const,
    status: "active" as const,
  };
  const middleware = createAuthenticateMiddleware({
    findUserById: async () => null,
  });
  const { response, clearedCookies } = createResponseWithCookieCapture();

  const error = await invoke(middleware, createRequest(activeTokenUser), response);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.errorCode, "SESSION_ACCOUNT_UNAVAILABLE");
  assert.deepEqual(clearedCookies, ["csl_token"]);
});

test("an active account with a changed role must sign in again", async () => {
  const activeUser = {
    _id: userId,
    email: "member@example.com",
    role: "user" as const,
    status: "active" as const,
  };
  const middleware = createAuthenticateMiddleware({
    findUserById: async () => activeUser as never,
  });
  const { response, clearedCookies } = createResponseWithCookieCapture();

  const error = await invoke(middleware, createRequest(activeUser, "admin"), response);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 401);
  assert.equal(error.errorCode, "SESSION_ROLE_CHANGED");
  assert.deepEqual(clearedCookies, ["csl_token"]);
});

test("an account without a recognized status is not mislabeled as blocked", async () => {
  const legacyUserWithoutStatus = {
    _id: userId,
    email: "legacy@example.com",
    role: "user" as const,
  };
  const middleware = createAuthenticateMiddleware({
    findUserById: async () => legacyUserWithoutStatus as never,
  });
  const { response, clearedCookies } = createResponseWithCookieCapture();

  const error = await invoke(middleware, createRequest(legacyUserWithoutStatus), response);

  assert.ok(error instanceof AppError);
  assert.equal(error.statusCode, 403);
  assert.equal(error.errorCode, "ACCOUNT_STATUS_UNAVAILABLE");
  assert.deepEqual(clearedCookies, ["csl_token"]);
});

test("admin authorization requires both the admin role and verified email", async () => {
  const unverifiedAdminRequest = {
    user: { id: userId, email: "admin@example.com", role: "admin", emailVerified: false },
  } as unknown as Request;
  const unverifiedError = await invoke(requireAdmin, unverifiedAdminRequest);
  assert.ok(unverifiedError instanceof AppError);
  assert.equal(unverifiedError.errorCode, "EMAIL_NOT_VERIFIED");

  const verifiedAdminRequest = {
    user: { id: userId, email: "admin@example.com", role: "admin", emailVerified: true },
  } as unknown as Request;
  assert.equal(await invoke(requireAdmin, verifiedAdminRequest), undefined);
});

test("prediction write middleware blocks unverified users and permits verified users", async () => {
  const unverifiedRequest = {
    user: { id: userId, email: "member@example.com", role: "user", emailVerified: false },
  } as unknown as Request;
  const error = await invoke(requireVerifiedEmail, unverifiedRequest);
  assert.ok(error instanceof AppError);
  assert.equal(error.errorCode, "PREDICTION_USER_NOT_VERIFIED");

  const verifiedRequest = {
    user: { id: userId, email: "member@example.com", role: "user", emailVerified: true },
  } as unknown as Request;
  assert.equal(await invoke(requireVerifiedEmail, verifiedRequest), undefined);
});
