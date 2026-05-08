import { Router } from "express";
import {
  createReactionController,
  deleteReactionController,
  listCommentReactionsController,
  listPostReactionsController,
  toggleCommentLikeController,
  togglePostLikeController,
} from "../controllers/reactionController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";
import { requireAppUser } from "../middlewares/chatmessaging/requireAppUser.js";
import { validateRequest } from "../middlewares/validateMiddleware.js";
import { AppError, toObjectId } from "../utils/errors.js";

const reactionRouter = Router();

const normalizeText = (value = "") => String(value || "").trim().toLowerCase();

const validateReactionPayload = (req) => {
  const targetType = normalizeText(req.body?.targetType);
  const targetId = toObjectId(req.body?.targetId, "targetId").toString();

  if (!["post", "comment"].includes(targetType)) {
    throw new AppError("targetType must be either post or comment.", 400, "INVALID_TARGET_TYPE");
  }

  return {
    targetType,
    targetId,
  };
};

const validateReactionDeletePayload = (req) => {
  const targetType = normalizeText(req.body?.targetType);
  const targetId = toObjectId(req.body?.targetId, "targetId").toString();

  if (!["post", "comment"].includes(targetType)) {
    throw new AppError("targetType must be either post or comment.", 400, "INVALID_TARGET_TYPE");
  }

  return {
    targetType,
    targetId,
  };
};

reactionRouter.use(requireFirebaseAuth, requireAppUser);

reactionRouter.post("/reactions", validateRequest(validateReactionPayload), createReactionController);
reactionRouter.delete("/reactions", validateRequest(validateReactionDeletePayload), deleteReactionController);
reactionRouter.post("/likes", validateRequest(validateReactionPayload), createReactionController);
reactionRouter.delete("/likes", validateRequest(validateReactionDeletePayload), deleteReactionController);
reactionRouter.post("/posts/:postId/like", togglePostLikeController);
reactionRouter.post("/comments/:commentId/like", toggleCommentLikeController);
reactionRouter.get("/posts/:postId/reactions", listPostReactionsController);
reactionRouter.get("/comments/:commentId/reactions", listCommentReactionsController);
reactionRouter.get("/posts/:postId/likes", listPostReactionsController);
reactionRouter.get("/comments/:commentId/likes", listCommentReactionsController);

export default reactionRouter;
