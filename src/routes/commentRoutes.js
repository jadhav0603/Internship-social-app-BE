import { Router } from "express";
import {
  createCommentController,
  deleteCommentController,
  hideCommentController,
  listCommentRepliesController,
  listPostCommentsController,
  pinCommentController,
  replyToCommentController,
  reportCommentController,
  updateCommentController,
} from "../controllers/commentController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";
import { requireAppUser } from "../middlewares/chatmessaging/requireAppUser.js";
import { createRateLimitMiddleware, validateRequest } from "../middlewares/validateMiddleware.js";
import env from "../config/env.js";
import { AppError, toObjectId } from "../utils/errors.js";

const commentRouter = Router();

const normalizeText = (value = "") => String(value || "").trim();

const normalizeMentionedUserIds = (value) => {
  if (value == null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new AppError("mentionedUserIds must be an array.", 400, "INVALID_MENTION_IDS");
  }

  return Array.from(new Set(value.map((item) => toObjectId(item, "mentionedUserId").toString())));
};

const requireCommentBody = (req) => ({
  text: (() => {
    const text = normalizeText(req.body?.text);

    if (!text) {
      throw new AppError("text is required.", 400, "COMMENT_TEXT_REQUIRED");
    }

    return text;
  })(),
  mentionedUserIds: normalizeMentionedUserIds(req.body?.mentionedUserIds),
});

const validateReportPayload = (req) => ({
  reason: normalizeText(req.body?.reason).slice(0, 240),
});

const validatePinPayload = (req) => {
  if (typeof req.body?.isPinned !== "boolean") {
    throw new AppError("isPinned must be a boolean.", 400, "INVALID_PIN_VALUE");
  }

  return {
    isPinned: req.body.isPinned,
  };
};

const validateHidePayload = (req) => {
  if (typeof req.body?.isHidden !== "boolean") {
    throw new AppError("isHidden must be a boolean.", 400, "INVALID_HIDE_VALUE");
  }

  return {
    isHidden: req.body.isHidden,
    reason: normalizeText(req.body?.reason).slice(0, 240),
  };
};

const commentRateLimit = createRateLimitMiddleware({
  windowMs: env.commentRateLimitWindowMs || 60_000,
  maxRequests: env.commentRateLimitMax || 8,
  keyResolver: (req) => req.currentUser?._id?.toString?.() || "",
  message: "Too many comment actions. Please slow down and try again shortly.",
});

commentRouter.use(requireFirebaseAuth, requireAppUser);

commentRouter
  .route("/posts/:postId/comments")
  .post(commentRateLimit, validateRequest(requireCommentBody), createCommentController)
  .get(listPostCommentsController);

commentRouter
  .route("/comments/:commentId/replies")
  .post(commentRateLimit, validateRequest(requireCommentBody), replyToCommentController)
  .get(listCommentRepliesController);

commentRouter
  .route("/comments/:commentId")
  .patch(validateRequest(requireCommentBody), updateCommentController)
  .delete(deleteCommentController);

commentRouter.post(
  "/comments/:commentId/report",
  validateRequest(validateReportPayload),
  reportCommentController,
);

commentRouter.post(
  "/comments/:commentId/pin",
  validateRequest(validatePinPayload),
  pinCommentController,
);

commentRouter.post(
  "/comments/:commentId/hide",
  validateRequest(validateHidePayload),
  hideCommentController,
);

export default commentRouter;
