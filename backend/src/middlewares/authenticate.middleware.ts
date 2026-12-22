import type { RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { appConfig } from "../config/env.config.js";
import { AUTH_COOKIE_NAME } from "../shared/constants/app.constants.js";
import { UserRepository } from "../modules/users/user.repository.js";
import { AppError } from "../shared/errors/appError.js";
import type { JwtAdminPayload } from "../modules/auth/auth.types.js";
import type { IUserRepository } from "../modules/users/user.interfaces.js";

const userRepository = new UserRepository();

function isAuthenticatedTokenPayload(payload: string | jwt.JwtPayload): payload is jwt.JwtPayload & JwtAdminPayload {
  return typeof payload !== "string"
    && typeof payload.sub === "string"
    && typeof payload.email === "string"
    && (payload.role === "admin" || payload.role === "user");
}

function clearSessionCookie(response: Response): void {
  response.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: appConfig.COOKIE_SECURE,
    sameSite: appConfig.COOKIE_SAME_SITE,
    path: "/",
  });
}

export function createAuthenticateMiddleware(repository: Pick<IUserRepository, "findUserById">): RequestHandler {
  return async (request, response, next) => {
    const token: unknown = request.cookies?.csl_token;
    if (typeof token !== "string" || token.length === 0) {
      next(new AppError("Authentication required", 401, "UNAUTHENTICATED"));
      return;
    }

    let decodedToken: string | jwt.JwtPayload;
    try {
      decodedToken = jwt.verify(token, appConfig.JWT_SECRET);
    } catch {
      clearSessionCookie(response);
      next(new AppError("Your session has expired or is invalid. Please sign in again.", 401, "INVALID_TOKEN"));
      return;
    }

    if (!isAuthenticatedTokenPayload(decodedToken)) {
      clearSessionCookie(response);
      next(new AppError("Your session is invalid. Please sign in again.", 401, "INVALID_TOKEN"));
      return;
    }

    try {
      const user = await repository.findUserById(decodedToken.sub);

      if (!user) {
        clearSessionCookie(response);
        next(new AppError(
          "Your saved session no longer matches an available account. Please sign in again.",
          401,
          "SESSION_ACCOUNT_UNAVAILABLE",
        ));
        return;
      }

      if (user.status === "blocked") {
        clearSessionCookie(response);
        next(new AppError(
          "Your account is blocked. Please contact an administrator.",
          403,
          "ACCOUNT_INACTIVE",
        ));
        return;
      }

      if (user.status !== "active") {
        clearSessionCookie(response);
        next(new AppError(
          "Your account status is unavailable. Please contact an administrator.",
          403,
          "ACCOUNT_STATUS_UNAVAILABLE",
        ));
        return;
      }

      if (user.role !== decodedToken.role) {
        clearSessionCookie(response);
        next(new AppError(
          "Your account permissions have changed. Please sign in again.",
          401,
          "SESSION_ROLE_CHANGED",
        ));
        return;
      }

      request.user = {
        id: String(user._id),
        role: user.role,
        email: user.email,
        emailVerified: user.emailVerified === true && user.emailVerifiedAt instanceof Date,
        isSuperAdmin: user.isSuperAdmin === true,
      };
      next();
    } catch (error: unknown) {
      next(error);
    }
  };
}

export const authenticate: RequestHandler = createAuthenticateMiddleware(userRepository);
