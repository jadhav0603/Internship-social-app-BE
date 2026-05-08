import {
  createComment,
  deleteComment,
  hideComment,
  listCommentReplies,
  listPostComments,
  pinComment,
  replyToComment,
  reportComment,
  updateComment,
} from "../services/commentService.js";
import { sendError, sendSuccess } from "../utils/response.js";

export const createCommentController = async (req, res) => {
  try {
    const comment = await createComment({
      postId: req.params.postId,
      currentUser: req.currentUser,
      text: req.validated?.text ?? req.body?.text,
      mentionedUserIds: req.validated?.mentionedUserIds ?? req.body?.mentionedUserIds,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Comment created successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to create comment.");
  }
};

export const listPostCommentsController = async (req, res) => {
  try {
    const result = await listPostComments({
      postId: req.params.postId,
      currentUser: req.currentUser,
      query: req.query,
    });

    return sendSuccess(res, {
      message: "Comments fetched successfully.",
      data: result,
    });
  } catch (error) {
    return sendError(res, error, "Unable to fetch comments.");
  }
};

export const listCommentRepliesController = async (req, res) => {
  try {
    const result = await listCommentReplies({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
      query: req.query,
    });

    return sendSuccess(res, {
      message: "Replies fetched successfully.",
      data: result,
    });
  } catch (error) {
    return sendError(res, error, "Unable to fetch replies.");
  }
};

export const replyToCommentController = async (req, res) => {
  try {
    const comment = await replyToComment({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
      text: req.validated?.text ?? req.body?.text,
      mentionedUserIds: req.validated?.mentionedUserIds ?? req.body?.mentionedUserIds,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Reply created successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to create reply.");
  }
};

export const updateCommentController = async (req, res) => {
  try {
    const comment = await updateComment({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
      text: req.validated?.text ?? req.body?.text,
      mentionedUserIds: req.validated?.mentionedUserIds ?? req.body?.mentionedUserIds,
    });

    return sendSuccess(res, {
      message: "Comment updated successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to update comment.");
  }
};

export const deleteCommentController = async (req, res) => {
  try {
    const comment = await deleteComment({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
    });

    return sendSuccess(res, {
      message: "Comment deleted successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to delete comment.");
  }
};

export const reportCommentController = async (req, res) => {
  try {
    const comment = await reportComment({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
      reason: req.validated?.reason ?? req.body?.reason,
    });

    return sendSuccess(res, {
      message: "Comment reported successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to report comment.");
  }
};

export const pinCommentController = async (req, res) => {
  try {
    const comment = await pinComment({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
      isPinned: req.validated?.isPinned ?? req.body?.isPinned,
    });

    return sendSuccess(res, {
      message: "Comment pin state updated successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to update pin state.");
  }
};

export const hideCommentController = async (req, res) => {
  try {
    const comment = await hideComment({
      commentId: req.params.commentId,
      currentUser: req.currentUser,
      isHidden: req.validated?.isHidden ?? req.body?.isHidden,
      reason: req.validated?.reason ?? req.body?.reason,
    });

    return sendSuccess(res, {
      message: "Comment visibility updated successfully.",
      data: { comment },
    });
  } catch (error) {
    return sendError(res, error, "Unable to update comment visibility.");
  }
};
