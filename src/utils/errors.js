import mongoose from "mongoose";

export class AppError extends Error {
  constructor(message, statusCode = 400, code = "BAD_REQUEST", details = null) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const toObjectId = (value, fieldName = "id") => {
  if (value instanceof mongoose.Types.ObjectId) {
    return value;
  }

  const normalizedValue = typeof value === "string" ? value.trim() : String(value || "");

  if (!mongoose.Types.ObjectId.isValid(normalizedValue)) {
    throw new AppError(`Invalid ${fieldName}.`, 400, "INVALID_OBJECT_ID");
  }

  return new mongoose.Types.ObjectId(normalizedValue);
};

export const parsePagination = (
  page,
  limit,
  {
    defaultPage = 1,
    defaultLimit = 10,
    maxLimit = 50,
  } = {},
) => {
  const parsedPage = Number(page);
  const parsedLimit = Number(limit);

  const safePage = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : defaultPage;
  const safeLimitRaw =
    Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : defaultLimit;
  const safeLimit = Math.min(safeLimitRaw, maxLimit);

  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  };
};

export const isDuplicateKeyError = (error) => error?.code === 11000;

export const toErrorResponse = (error, fallbackMessage = "Something went wrong.") => {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      details: error.details || null,
    };
  }

  if (isDuplicateKeyError(error)) {
    return {
      statusCode: 409,
      code: "DUPLICATE_RESOURCE",
      message: "Resource already exists.",
      details: null,
    };
  }

  return {
    statusCode: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: error?.message || fallbackMessage,
    details: null,
  };
};
