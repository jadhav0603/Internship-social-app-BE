import {
  likeTarget,
  listTargetLikes,
  toggleLikeByTarget,
  unlikeTarget,
} from "../services/reactionService.js";
import { sendError, sendSuccess } from "../utils/response.js";

export const createReactionController = async (req, res) => {
  try {
    const result = await likeTarget({
      currentUser: req.currentUser,
      targetType: req.validated?.targetType ?? req.body?.targetType,
      targetId: req.validated?.targetId ?? req.body?.targetId,
    });

    return sendSuccess(res, {
      statusCode: result.wasCreated ? 201 : 200,
      message: result.wasCreated ? "Like added successfully." : "Target already liked.",
      data: {
        ...result,
        likesCount: result.likeSummary.total,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to like target.");
  }
};

export const deleteReactionController = async (req, res) => {
  try {
    const result = await unlikeTarget({
      currentUser: req.currentUser,
      targetType: req.validated?.targetType ?? req.body?.targetType,
      targetId: req.validated?.targetId ?? req.body?.targetId,
    });

    return sendSuccess(res, {
      message: result.removed ? "Like removed successfully." : "No like found to remove.",
      data: {
        ...result,
        likesCount: result.likeSummary.total,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to remove like.");
  }
};

export const togglePostLikeController = async (req, res) => {
  try {
    const result = await toggleLikeByTarget({
      currentUser: req.currentUser,
      targetType: "post",
      targetId: req.params.postId,
    });

    return sendSuccess(res, {
      message: result.action === "liked" ? "Post liked successfully." : "Post unliked successfully.",
      data: {
        ...result,
        likesCount: result.likeSummary.total,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to toggle post like.");
  }
};

export const toggleCommentLikeController = async (req, res) => {
  try {
    const result = await toggleLikeByTarget({
      currentUser: req.currentUser,
      targetType: "comment",
      targetId: req.params.commentId,
    });

    return sendSuccess(res, {
      message:
        result.action === "liked" ? "Comment liked successfully." : "Comment unliked successfully.",
      data: {
        ...result,
        likesCount: result.likeSummary.total,
      },
    });
  } catch (error) {
    return sendError(res, error, "Unable to toggle comment like.");
  }
};

export const listPostReactionsController = async (req, res) => {
  try {
    const result = await listTargetLikes({
      currentUser: req.currentUser,
      targetType: "post",
      targetId: req.params.postId,
      query: req.query,
    });

    return sendSuccess(res, {
      message: "Post likes fetched successfully.",
      data: result,
    });
  } catch (error) {
    return sendError(res, error, "Unable to fetch post likes.");
  }
};

export const listCommentReactionsController = async (req, res) => {
  try {
    const result = await listTargetLikes({
      currentUser: req.currentUser,
      targetType: "comment",
      targetId: req.params.commentId,
      query: req.query,
    });

    return sendSuccess(res, {
      message: "Comment likes fetched successfully.",
      data: result,
    });
  } catch (error) {
    return sendError(res, error, "Unable to fetch comment likes.");
  }
};
