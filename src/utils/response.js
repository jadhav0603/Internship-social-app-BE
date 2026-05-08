import { toErrorResponse } from "./errors.js";

export const sendSuccess = (
  res,
  {
    statusCode = 200,
    message = "Success",
    data = null,
  } = {},
) =>
  res.status(statusCode).json({
    success: true,
    message,
    data,
  });

export const sendError = (res, error, fallbackMessage) => {
  const failure = toErrorResponse(error, fallbackMessage);

  return res.status(failure.statusCode).json({
    success: false,
    code: failure.code,
    message: failure.message,
    details: failure.details,
  });
};
