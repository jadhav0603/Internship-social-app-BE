import { AppError } from "../utils/errors.js";
import { sendError } from "../utils/response.js";

export const validateRequest = (resolver) => (req, res, next) => {
  try {
    const resolvedValue = resolver(req) || {};
    req.validated = {
      ...(req.validated || {}),
      ...resolvedValue,
    };
    next();
  } catch (error) {
    return sendError(res, error, "Request validation failed.");
  }
};

export const createRateLimitMiddleware = ({
  windowMs,
  maxRequests,
  keyResolver,
  message,
}) => {
  const requestsByKey = new Map();

  return (req, res, next) => {
    try {
      const key = keyResolver(req);

      if (!key) {
        next();
        return;
      }

      const now = Date.now();
      const currentEntry = requestsByKey.get(key);

      if (!currentEntry || currentEntry.expiresAt <= now) {
        requestsByKey.set(key, {
          count: 1,
          expiresAt: now + windowMs,
        });
        next();
        return;
      }

      if (currentEntry.count >= maxRequests) {
        throw new AppError(message || "Too many requests.", 429, "RATE_LIMITED");
      }

      currentEntry.count += 1;
      next();
    } catch (error) {
      return sendError(res, error, "Rate limit check failed.");
    }
  };
};
