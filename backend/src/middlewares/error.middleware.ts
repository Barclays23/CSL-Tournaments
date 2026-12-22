import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, Response } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { ZodError } from "zod";
import { AppError } from "../shared/errors/appError.js";
import { HTTP_STATUS } from "../shared/constants/http-status.constants.js";
import type { ApiErrorResponse } from "../shared/responses/response.types.js";

type ErrorClassification = {
  statusCode: number;
  errorCode: string;
};

function sendApiError(
  response: Response,
  statusCode: number,
  payload: ApiErrorResponse,
): void {
  response.status(statusCode).json(payload);
}

function mapZodIssuesToFieldErrors(error: ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const fieldPath = issue.path.join(".");
    if (fieldPath && fieldErrors[fieldPath] === undefined) {
      fieldErrors[fieldPath] = issue.message;
    }
  }
  return fieldErrors;
}

function mapMongooseValidationErrors(error: mongoose.Error.ValidationError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const [fieldName, validationError] of Object.entries(error.errors)) {
    fieldErrors[fieldName] = validationError.message;
  }
  return fieldErrors;
}

function classifyError(error: unknown): ErrorClassification {
  if (error instanceof AppError) {
    return { statusCode: error.statusCode, errorCode: error.errorCode };
  }
  if (error instanceof ZodError) {
    return { statusCode: HTTP_STATUS.BAD_REQUEST, errorCode: "VALIDATION_ERROR" };
  }
  if (error instanceof multer.MulterError) {
    return {
      statusCode: error.code === "LIMIT_FILE_SIZE" ? HTTP_STATUS.PAYLOAD_TOO_LARGE : HTTP_STATUS.BAD_REQUEST,
      errorCode: error.code,
    };
  }
  if (error instanceof mongoose.Error.ValidationError) {
    return { statusCode: HTTP_STATUS.BAD_REQUEST, errorCode: "VALIDATION_ERROR" };
  }
  if (error instanceof mongoose.Error.CastError) {
    return { statusCode: HTTP_STATUS.BAD_REQUEST, errorCode: "INVALID_VALUE" };
  }
  if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
    return { statusCode: HTTP_STATUS.CONFLICT, errorCode: "DUPLICATE_VALUE" };
  }
  if (error instanceof Error && error.message === "Only JPG, PNG, WEBP or AVIF images are allowed") {
    return { statusCode: HTTP_STATUS.BAD_REQUEST, errorCode: "INVALID_IMAGE" };
  }
  return {
    statusCode: HTTP_STATUS.INTERNAL_SERVER_ERROR,
    errorCode: "INTERNAL_SERVER_ERROR",
  };
}

function sanitizeDiagnosticText(value: string): string {
  return value
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'\x60]+/gi, "[REDACTED_MONGODB_URI]")
    .slice(0, 300);
}

function getSafeDatabaseErrorDetails(error: unknown): { databaseErrorCode?: string | number; databaseErrorName?: string } {
  if (typeof error !== "object" || error === null) return {};

  const candidate = error as { code?: unknown; codeName?: unknown };
  const details: { databaseErrorCode?: string | number; databaseErrorName?: string } = {};

  if (typeof candidate.code === "number" || (typeof candidate.code === "string" && candidate.code.length <= 40)) {
    details.databaseErrorCode = candidate.code;
  }
  if (typeof candidate.codeName === "string" && candidate.codeName.length <= 100) {
    details.databaseErrorName = candidate.codeName;
  }

  return details;
}

function logApiDiagnostic(
  error: unknown,
  request: Parameters<ErrorRequestHandler>[0],
  response: Response,
  classification: ErrorClassification,
): void {
  const suppliedRequestId = request.get("x-request-id");
  const requestId = suppliedRequestId && /^[A-Za-z0-9._-]{1,80}$/.test(suppliedRequestId)
    ? suppliedRequestId
    : randomUUID();

  response.setHeader("X-Request-Id", requestId);

  const errorMessage = error instanceof Error
    ? sanitizeDiagnosticText(error.message)
    : "A non-Error value was thrown";
  const stack = error instanceof Error && classification.statusCode >= 500 && error.stack
    ? error.stack.split("\n").slice(0, 6).map(sanitizeDiagnosticText).join("\n")
    : undefined;

  const diagnostic = {
    requestId,
    route: `${request.method} ${request.originalUrl.split("?")[0]}`,
    statusCode: classification.statusCode,
    errorCode: classification.errorCode,
    errorName: error instanceof Error ? error.name : typeof error,
    errorMessage,
    ...getSafeDatabaseErrorDetails(error),
    database: mongoose.connection.name || null,
    databaseHost: mongoose.connection.host || null,
    databaseConnectionState: mongoose.connection.readyState,
    ...(stack ? { stack } : {}),
  };

  if (classification.statusCode >= 500) {
    console.error("[API_DIAGNOSTIC]", diagnostic);
  } else {
    console.warn("[API_DIAGNOSTIC]", diagnostic);
  }
}

export const errorMiddleware: ErrorRequestHandler = (error: unknown, request, response, _next): void => {
  const classification = classifyError(error);
  logApiDiagnostic(error, request, response, classification);

  if (error instanceof AppError) {
    const payload: ApiErrorResponse = {
      success: false,
      message: error.message,
      errorCode: error.errorCode,
      ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
    };
    sendApiError(response, error.statusCode, payload);
    return;
  }

  if (error instanceof ZodError) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Validation failed",
      errorCode: "VALIDATION_ERROR",
      fieldErrors: mapZodIssuesToFieldErrors(error),
    };
    sendApiError(response, HTTP_STATUS.BAD_REQUEST, payload);
    return;
  }

  if (error instanceof multer.MulterError) {
    const tooLarge: boolean = error.code === "LIMIT_FILE_SIZE";
    const payload: ApiErrorResponse = {
      success: false,
      message: tooLarge ? "Image exceeds the upload size limit" : error.message,
      errorCode: error.code,
    };
    sendApiError(response, tooLarge ? HTTP_STATUS.PAYLOAD_TOO_LARGE : HTTP_STATUS.BAD_REQUEST, payload);
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const payload: ApiErrorResponse = {
      success: false,
      message: "Database validation failed",
      errorCode: "VALIDATION_ERROR",
      fieldErrors: mapMongooseValidationErrors(error),
    };
    sendApiError(response, 400, payload);
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    sendApiError(response, 400, {
      success: false,
      message: "Invalid identifier or value",
      errorCode: "INVALID_VALUE",
    });
    return;
  }

  if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
    sendApiError(response, HTTP_STATUS.CONFLICT, {
      success: false,
      message: "A record with this value already exists",
      errorCode: "DUPLICATE_VALUE",
    });
    return;
  }

  if (error instanceof Error && error.message === "Only JPG, PNG, WEBP or AVIF images are allowed") {
    sendApiError(response, 400, {
      success: false,
      message: error.message,
      errorCode: "INVALID_IMAGE",
    });
    return;
  }

  sendApiError(response, HTTP_STATUS.INTERNAL_SERVER_ERROR, {
    success: false,
    message: "An unexpected server error occurred",
    errorCode: "INTERNAL_SERVER_ERROR",
  });
};
