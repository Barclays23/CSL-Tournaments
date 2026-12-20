import type { RequestHandler } from "express";
import { AppError } from "../shared/errors/appError.js";

export const requireVerifiedEmail: RequestHandler = (request, _response, next) => {
  if (request.user?.emailVerified !== true) {
    return next(new AppError("Please verify your email address before submitting or editing predictions.", 403, "PREDICTION_USER_NOT_VERIFIED"));
  }
  next();
};
