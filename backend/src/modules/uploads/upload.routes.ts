import { Router, type RequestHandler } from "express";
import { authenticate } from "../../middlewares/authenticate.middleware.js";
import { imageUpload } from "../../middlewares/upload.middleware.js";
import { uploadLimiter } from "../../middlewares/rateLimit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { uploadController } from "../../container/dependencies.js";
import { imageUploadSchema } from "./upload.schema.js";
import { AppError } from "../../shared/errors/appError.js";

export const uploadRouter = Router();

const authorizeUploadPurpose: RequestHandler = (request, _response, next) => {
  if (request.user?.role === "admin" || request.body?.purpose === "user-profile") {
    next();
    return;
  }
  next(new AppError("Administrator privileges required for this upload", 403, "FORBIDDEN"));
};

uploadRouter.post(
  "/",
  uploadLimiter,
  authenticate,
  imageUpload.single("file"),
  validate(imageUploadSchema),
  authorizeUploadPurpose,
  uploadController.uploadImage,
);
