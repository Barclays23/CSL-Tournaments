import { AppError } from "../../shared/errors/appError.js";
import { IMAGE_UPLOAD_LIMITS, SUPPORTED_IMAGE_MIME_TYPES } from "../../shared/constants/file.constants.js";
import type { ImageUploadFile } from "./upload.types.js";

export function assertValidImageUploadFile(file: Pick<ImageUploadFile, "mimetype" | "size">): void {
  if (!SUPPORTED_IMAGE_MIME_TYPES.includes(file.mimetype as (typeof SUPPORTED_IMAGE_MIME_TYPES)[number])) {
    throw new AppError("Unsupported image type", 400, "INVALID_IMAGE");
  }
  if (!Number.isFinite(file.size) || file.size < 0 || file.size > IMAGE_UPLOAD_LIMITS.MAX_SIZE_BYTES) {
    throw new AppError("Image must be 2 MB or smaller", 400, "IMAGE_TOO_LARGE");
  }
}
