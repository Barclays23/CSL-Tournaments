import assert from "node:assert/strict";
import test from "node:test";
import { IMAGE_UPLOAD_LIMITS } from "../../shared/constants/file.constants.js";
import { assertValidImageUploadFile } from "./upload.validation.js";

test("shared upload rules accept supported image MIME types within the configured size limit", () => {
  assert.doesNotThrow(() => assertValidImageUploadFile({ mimetype: "image/jpeg", size: IMAGE_UPLOAD_LIMITS.MAX_SIZE_BYTES }));
  assert.doesNotThrow(() => assertValidImageUploadFile({ mimetype: "image/webp", size: 1024 }));
  assert.doesNotThrow(() => assertValidImageUploadFile({ mimetype: "image/avif", size: 1024 }));
});

test("shared upload rules reject unsupported MIME types", () => {
  assert.throws(
    () => assertValidImageUploadFile({ mimetype: "image/svg+xml", size: 1024 }),
    (error: unknown) => Boolean(error && typeof error === "object" && "errorCode" in error && error.errorCode === "INVALID_IMAGE"),
  );
});

test("shared upload rules reject images larger than the existing 2 MB limit", () => {
  assert.throws(
    () => assertValidImageUploadFile({ mimetype: "image/jpeg", size: IMAGE_UPLOAD_LIMITS.MAX_SIZE_BYTES + 1 }),
    (error: unknown) => Boolean(error && typeof error === "object" && "errorCode" in error && error.errorCode === "IMAGE_TOO_LARGE"),
  );
});
