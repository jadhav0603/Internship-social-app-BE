import Comment from "../models/commentModel.js";
import Post from "../models/postModel.js";
import User from "../models/userModel.js";
import { createCommentDocument, countComments, findCommentById, listComments, saveCommentDocument } from "../repositories/commentRepository.js";
import { buildLikeSummaryMap } from "../repositories/reactionRepository.js";
import env from "../config/env.js";
import { createAndPushNotification } from "./notificationService.js";
import { NOTIFICATION_TYPE } from "../models/notificationModel.js";
import { emitPostRoomEvent } from "../socket/commentSocket.js";
import { AppError, parsePagination, toObjectId } from "../utils/errors.js";

const MAX_COMMENT_LENGTH = 1000;
const DEFAULT_BLOCKED_WORDS = ["abuse", "slur", "hateword"];

const normalizeText = (value = "") => String(value || "").trim();

const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const BLOCKED_WORDS = (env.commentBlockedWords?.length ? env.commentBlockedWords : DEFAULT_BLOCKED_WORDS)
  .map((word) => normalizeText(word).toLowerCase())
  .filter(Boolean);

const toPublicUser = (user) => {
  if (!user) {
    return null;
  }

  return {
    id: user._id.toString(),
    firebaseUid: user.firebaseUid,
    displayName: user.displayName || user.email || "User",
    email: user.email,
    photoURL: user.photoURL,
    isVerified: Boolean(user.emailVerified),
  };
};

const toUserIdString = (value) => value?._id?.toString?.() || value?.toString?.() || "";

const buildEmptyLikeSummary = () => ({
  total: 0,
  likedByCurrentUser: false,
});

const isBlockedWordPresent = (text) =>
  BLOCKED_WORDS.some((word) => new RegExp(`(^|\\b)${escapeRegex(word)}(\\b|$)`, "i").test(text));

const normalizeMentionedUserIds = (mentionedUserIds = []) => {
  if (!Array.isArray(mentionedUserIds) || mentionedUserIds.length === 0) {
    return [];
  }

  return Array.from(new Set(mentionedUserIds.map((id) => toObjectId(id, "mentionedUserId").toString())));
};

const mergeMentionedUserIds = (...groups) =>
  Array.from(
    new Set(
      groups
        .flat()
        .filter(Boolean)
        .map((value) => toObjectId(value, "mentionedUserId").toString()),
    ),
  );

const resolveMentionedUsers = async (mentionedUserIds = []) => {
  if (mentionedUserIds.length === 0) {
    return [];
  }

  const users = await User.find({
    _id: {
      $in: mentionedUserIds.map((userId) => toObjectId(userId, "mentionedUserId")),
    },
  }).select("displayName email photoURL firebaseUid emailVerified");

  return users;
};

const validateCommentText = (text) => {
  const normalizedText = normalizeText(text);

  if (!normalizedText) {
    throw new AppError("Comment text is required.", 400, "COMMENT_TEXT_REQUIRED");
  }

  if (normalizedText.length > MAX_COMMENT_LENGTH) {
    throw new AppError(
      `Comment text cannot exceed ${MAX_COMMENT_LENGTH} characters.`,
      400,
      "COMMENT_TEXT_TOO_LONG",
    );
  }

  if (isBlockedWordPresent(normalizedText)) {
    throw new AppError(
      "Comment contains blocked abusive language.",
      422,
      "COMMENT_BLOCKED_LANGUAGE",
    );
  }

  return normalizedText;
};

const loadPostOrThrow = async (postId) => {
  const normalizedPostId = toObjectId(postId, "postId");
  const post = await Post.findById(normalizedPostId).select(
    "author userId firebaseUid likesCount commentsCount isActive createdAt",
  );

  if (!post || post.isActive === false) {
    throw new AppError("Post not found.", 404, "POST_NOT_FOUND");
  }

  return post;
};

const isObjectIdString = (value = "") => /^[a-f\d]{24}$/i.test(String(value).trim());

const resolvePostOwnerId = async (post) => {
  const authorId = post?.author?.toString?.() || "";
  if (authorId) {
    return authorId;
  }

  const rawUserId = String(post?.userId || "").trim();
  if (isObjectIdString(rawUserId)) {
    return rawUserId;
  }

  const firebaseUid = String(post?.firebaseUid || "").trim();
  if (!firebaseUid) {
    return "";
  }

  const owner = await User.findOne({ firebaseUid }).select("_id");
  return owner?._id?.toString?.() || "";
};

const loadCommentOrThrow = async (commentId) => {
  const normalizedCommentId = toObjectId(commentId, "commentId");
  const comment = await findCommentById(normalizedCommentId);

  if (!comment) {
    throw new AppError("Comment not found.", 404, "COMMENT_NOT_FOUND");
  }

  return comment;
};

const isPostOwner = (currentUser, post) =>
  Boolean(
    post?.author?.toString?.() === currentUser._id.toString() ||
      (post?.firebaseUid && post.firebaseUid === currentUser.firebaseUid) ||
      (post?.userId && post.userId === currentUser.firebaseUid),
  );

const canDeleteComment = (currentUser, post, comment) =>
  Boolean(comment.userId?._id?.toString?.() === currentUser._id.toString() || isPostOwner(currentUser, post));

const canModerateComment = (currentUser, post) => isPostOwner(currentUser, post);

const getCommentState = (comment) => {
  if (comment.isDeleted) {
    return "deleted";
  }

  return "active";
};

const getVisibleCommentText = (comment, currentUserId, postOwnerId) => {
  const commentOwnerId = comment.userId?._id?.toString?.() || comment.userId?.toString?.() || "";
  const viewerId = currentUserId?.toString?.() || "";
  const ownerId = postOwnerId?.toString?.() || "";
  const isPrivilegedViewer = viewerId && (viewerId === commentOwnerId || viewerId === ownerId);

  if (comment.isDeleted) {
    return "Comment deleted.";
  }

  return comment.text;
};

const toCommentResponse = (comment, { currentUser, post, likeSummary } = {}) => {
  const postOwnerId = post?.author?.toString?.() || "";
  const currentUserId = currentUser?._id?.toString?.() || "";
  const commentOwnerId = comment.userId?._id?.toString?.() || comment.userId?.toString?.() || "";
  const resolvedLikeSummary = likeSummary || buildEmptyLikeSummary();
  const parentComment = comment.parentId && typeof comment.parentId === "object" ? comment.parentId : null;

  return {
    id: comment._id.toString(),
    postId: comment.postId.toString(),
    parentId: parentComment?._id?.toString?.() || comment.parentId?.toString?.() || null,
    text: getVisibleCommentText(comment, currentUserId, postOwnerId),
    originalText:
      currentUserId && (currentUserId === commentOwnerId || currentUserId === postOwnerId)
        ? comment.text
        : undefined,
    author: toPublicUser(comment.userId),
    mentionedUserIds: Array.isArray(comment.mentionedUserIds)
      ? comment.mentionedUserIds.map((user) => toUserIdString(user)).filter(Boolean)
      : [],
    mentions: Array.isArray(comment.mentionedUserIds)
      ? comment.mentionedUserIds.map(toPublicUser).filter(Boolean)
      : [],
    mentionedNames: Array.isArray(comment.mentionedUserIds)
      ? comment.mentionedUserIds
          .map((user) => user?.displayName || user?.email || "")
          .filter(Boolean)
      : [],
    likesCount: comment.likesCount,
    likeSummary: resolvedLikeSummary,
    isLiked: resolvedLikeSummary.likedByCurrentUser,
    repliesCount: comment.repliesCount,
    reportCount: comment.reportCount,
    isEdited: comment.isEdited,
    isDeleted: comment.isDeleted,
    deletedAt: comment.deletedAt,
    isPinned: comment.isPinned,
    state: getCommentState(comment),
    replyingTo: parentComment
      ? {
          commentId: parentComment._id.toString(),
          user: toPublicUser(parentComment.userId),
          isDeleted: Boolean(parentComment.isDeleted),
        }
      : null,
    permissions: {
      canEdit: currentUserId === commentOwnerId && !comment.isDeleted,
      canDelete: currentUser ? canDeleteComment(currentUser, post, comment) : false,
      canModerate: currentUser ? canModerateComment(currentUser, post) : false,
      canReply: !comment.isDeleted,
    },
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
};

const buildListResponse = async (comments, { currentUser, post }) => {
  const summaryMap = await buildLikeSummaryMap({
    targetType: "comment",
    targetIds: comments.map((comment) => comment._id),
    currentUserId: currentUser?._id || null,
  });

  return comments.map((comment) =>
    toCommentResponse(comment, {
      currentUser,
      post,
      likeSummary: summaryMap[comment._id.toString()],
    }),
  );
};

const sendReplyNotification = async ({ reply, parentComment, actor }) => {
  const targetUserId = parentComment.userId?._id?.toString?.() || parentComment.userId?.toString?.();

  if (!targetUserId || targetUserId === actor._id.toString()) {
    return;
  }

  await createAndPushNotification({
    recipientId: targetUserId,
    actorId: actor._id.toString(),
    type: NOTIFICATION_TYPE.COMMENT_REPLY,
    postId: reply.postId?.toString() || null,
    commentId: parentComment._id?.toString() || null,
    title: "New reply",
    body: `${actor.displayName || actor.email || "Someone"} replied to your comment.`,
    data: {
      postId: reply.postId?.toString() || "",
      commentId: parentComment._id?.toString() || "",
      replyId: reply._id?.toString() || "",
      actorId: actor._id.toString(),
    },
  });
};

const sendPostCommentNotification = async ({ comment, post, actor }) => {
  const postOwnerId = await resolvePostOwnerId(post);
  const actorId = actor?._id?.toString?.() || "";

  if (!postOwnerId || !actorId || postOwnerId === actorId) {
    return;
  }

  await createAndPushNotification({
    recipientId: postOwnerId,
    actorId,
    type: NOTIFICATION_TYPE.COMMENT,
    postId: post._id?.toString?.() || null,
    commentId: comment._id?.toString?.() || null,
    title: "New comment",
    body: `${actor.displayName || actor.email || "Someone"} commented on your post.`,
    data: {
      postId: post._id?.toString?.() || "",
      commentId: comment._id?.toString?.() || "",
      actorId,
      cta: "view_post",
    },
  });
};

/**
 * Send push notifications to all mentioned users.
 * Fires all pushes in parallel and swallows individual failures.
 */
const sendMentionNotifications = async ({ mentions, comment, actor, post }) => {
  if (!mentions || mentions.length === 0) {
    return;
  }

  const actorId = actor._id.toString();
  const postId = (comment.postId || post?._id)?.toString();
  const commentId = comment._id?.toString();
  const topLevelCommentId =
    comment.parentId?._id?.toString?.() ||
    comment.parentId?.toString?.() ||
    commentId ||
    "";
  const actorName = actor.displayName || actor.email?.split("@")[0] || "Someone";
  const bodyPreview = (comment.text || "").slice(0, 80);

  await Promise.allSettled(
    mentions
      .filter((u) => u._id.toString() !== actorId)
      .map((user) =>
        createAndPushNotification({
          recipientId: user._id.toString(),
          actorId,
          type: NOTIFICATION_TYPE.COMMENT_MENTION,
          postId: postId || null,
          commentId: commentId || null,
          title: `${actorName} mentioned you`,
          body: bodyPreview || "You were mentioned in a comment.",
          data: {
            postId: postId || "",
            commentId: commentId || "",
            topLevelCommentId,
            actorId,
          },
        }),
      ),
  );
};

const normalizeSort = (sort) => {
  switch (normalizeText(sort).toLowerCase()) {
    case "oldest":
      return { isPinned: -1, createdAt: 1 };
    case "top":
      return { isPinned: -1, likesCount: -1, createdAt: -1 };
    case "latest":
    default:
      return { isPinned: -1, createdAt: -1 };
  }
};

const normalizeReplySort = (sort) => {
  switch (normalizeText(sort).toLowerCase()) {
    case "latest":
      return { createdAt: -1 };
    case "top":
      return { likesCount: -1, createdAt: 1 };
    case "oldest":
    default:
      return { createdAt: 1 };
  }
};

export const createComment = async ({ postId, currentUser, text, mentionedUserIds = [] }) => {
  const [post, mentions] = await Promise.all([
    loadPostOrThrow(postId),
    resolveMentionedUsers(normalizeMentionedUserIds(mentionedUserIds)),
  ]);

  const normalizedText = validateCommentText(text);
  const comment = await createCommentDocument({
    postId: post._id,
    userId: currentUser._id,
    parentId: null,
    text: normalizedText,
    mentionedUserIds: mentions.map((user) => user._id),
  });

  await Post.findByIdAndUpdate(post._id, {
    $inc: { commentsCount: 1 },
  });

  const response = toCommentResponse(comment, {
    currentUser,
    post,
  });

  emitPostRoomEvent(post._id, "comment:created", {
    postId: post._id.toString(),
    comment: response,
  });

  await sendPostCommentNotification({
    comment,
    post,
    actor: currentUser,
  });

  // Fire mention notifications (non-blocking)
  sendMentionNotifications({ mentions, comment, actor: currentUser, post }).catch(() => {});

  return response;
};

export const listPostComments = async ({ postId, currentUser, query = {} }) => {
  const post = await loadPostOrThrow(postId);
  const pagination = parsePagination(query.page, query.limit, {
    defaultLimit: 15,
    maxLimit: 50,
  });

  const filters = {
    postId: post._id,
    parentId: null,
  };

  const [items, total] = await Promise.all([
    listComments({
      filters,
      sort: normalizeSort(query.sort),
      skip: pagination.skip,
      limit: pagination.limit,
    }),
    countComments(filters),
  ]);

  return {
    items: await buildListResponse(items, { currentUser, post }),
    page: pagination.page,
    limit: pagination.limit,
    total,
    hasMore: pagination.skip + items.length < total,
  };
};

export const listCommentReplies = async ({ commentId, currentUser, query = {} }) => {
  const parentComment = await loadCommentOrThrow(commentId);
  const post = await loadPostOrThrow(parentComment.postId);
  const pagination = parsePagination(query.page, query.limit, {
    defaultLimit: 10,
    maxLimit: 50,
  });

  const filters = {
    parentId: parentComment._id,
  };

  const [items, total] = await Promise.all([
    listComments({
      filters,
      sort: normalizeReplySort(query.sort),
      skip: pagination.skip,
      limit: pagination.limit,
    }),
    countComments(filters),
  ]);

  return {
    parentComment: toCommentResponse(parentComment, { currentUser, post }),
    items: await buildListResponse(items, { currentUser, post }),
    page: pagination.page,
    limit: pagination.limit,
    total,
    hasMore: pagination.skip + items.length < total,
  };
};

export const getCommentContext = async ({ commentId, currentUser }) => {
  const targetComment = await loadCommentOrThrow(commentId);
  const topLevelCommentId =
    targetComment.parentId?._id?.toString?.() ||
    targetComment.parentId?.toString?.() ||
    targetComment._id.toString();

  const [post, topLevelComment] = await Promise.all([
    loadPostOrThrow(targetComment.postId),
    topLevelCommentId === targetComment._id.toString()
      ? Promise.resolve(targetComment)
      : loadCommentOrThrow(topLevelCommentId),
  ]);

  const targetIds =
    topLevelCommentId === targetComment._id.toString()
      ? [targetComment._id]
      : [topLevelComment._id, targetComment._id];
  const summaryMap = await buildLikeSummaryMap({
    targetType: "comment",
    targetIds,
    currentUserId: currentUser?._id || null,
  });

  return {
    postId: post._id.toString(),
    topLevelCommentId,
    topLevelComment: toCommentResponse(topLevelComment, {
      currentUser,
      post,
      likeSummary: summaryMap[topLevelComment._id.toString()],
    }),
    targetComment: toCommentResponse(targetComment, {
      currentUser,
      post,
      likeSummary: summaryMap[targetComment._id.toString()],
    }),
  };
};

export const replyToComment = async ({
  commentId,
  currentUser,
  text,
  mentionedUserIds = [],
}) => {
  const parentComment = await loadCommentOrThrow(commentId);

  if (parentComment.isDeleted) {
    throw new AppError("You cannot reply to this comment.", 409, "COMMENT_NOT_REPLYABLE");
  }

  const automaticMentionIds =
    parentComment.userId?._id?.toString?.() || parentComment.userId?.toString?.()
      ? [parentComment.userId._id?.toString?.() || parentComment.userId.toString()]
      : [];
  const mergedMentionIds = mergeMentionedUserIds(automaticMentionIds, normalizeMentionedUserIds(mentionedUserIds));

  const [post, mentions] = await Promise.all([
    loadPostOrThrow(parentComment.postId),
    resolveMentionedUsers(mergedMentionIds),
  ]);

  const normalizedText = validateCommentText(text);
  const topLevelParentId = parentComment.parentId || parentComment._id;

  const reply = await createCommentDocument({
    postId: parentComment.postId,
    userId: currentUser._id,
    parentId: topLevelParentId,
    text: normalizedText,
    mentionedUserIds: mentions.map((user) => user._id),
  });

  await Promise.all([
    Comment.findByIdAndUpdate(topLevelParentId, { $inc: { repliesCount: 1 } }),
    Post.findByIdAndUpdate(parentComment.postId, { $inc: { commentsCount: 1 } }),
  ]);

  const response = toCommentResponse(reply, { currentUser, post });

  emitPostRoomEvent(parentComment.postId, "reply:created", {
    postId: parentComment.postId.toString(),
    parentId: topLevelParentId.toString(),
    comment: response,
  });

  emitPostRoomEvent(parentComment.postId, "comment:created", {
    postId: parentComment.postId.toString(),
    comment: response,
  });

  await sendReplyNotification({
    reply,
    parentComment,
    actor: currentUser,
  });

  // Fire mention notifications (non-blocking)
  sendMentionNotifications({ mentions, comment: reply, actor: currentUser, post }).catch(() => {});

  return response;
};

export const updateComment = async ({ commentId, currentUser, text, mentionedUserIds = [] }) => {
  const comment = await loadCommentOrThrow(commentId);

  if (comment.userId?._id?.toString?.() !== currentUser._id.toString()) {
    throw new AppError("You can only edit your own comments.", 403, "COMMENT_EDIT_FORBIDDEN");
  }

  if (comment.isDeleted) {
    throw new AppError("Deleted comments cannot be edited.", 409, "COMMENT_ALREADY_DELETED");
  }

  const inheritedMentionIds =
    comment.parentId?.userId?._id?.toString?.() || comment.parentId?.userId?.toString?.()
      ? [comment.parentId.userId._id?.toString?.() || comment.parentId.userId.toString()]
      : [];
  const mergedMentionIds = comment.parentId
    ? mergeMentionedUserIds(inheritedMentionIds, normalizeMentionedUserIds(mentionedUserIds))
    : normalizeMentionedUserIds(mentionedUserIds);

  const [post, mentions] = await Promise.all([
    loadPostOrThrow(comment.postId),
    resolveMentionedUsers(mergedMentionIds),
  ]);

  const normalizedText = validateCommentText(text);
  comment.text = normalizedText;
  comment.mentionedUserIds = mentions.map((user) => user._id);
  comment.isEdited = true;

  const savedComment = await saveCommentDocument(comment);
  const response = toCommentResponse(savedComment, {
    currentUser,
    post,
  });

  emitPostRoomEvent(savedComment.postId, "comment:updated", {
    postId: savedComment.postId.toString(),
    comment: response,
  });

  return response;
};

export const deleteComment = async ({ commentId, currentUser }) => {
  const comment = await loadCommentOrThrow(commentId);
  const post = await loadPostOrThrow(comment.postId);

  if (!canDeleteComment(currentUser, post, comment)) {
    throw new AppError("You are not allowed to delete this comment.", 403, "COMMENT_DELETE_FORBIDDEN");
  }

  if (comment.isDeleted) {
    throw new AppError("Comment is already deleted.", 409, "COMMENT_ALREADY_DELETED");
  }

  // Count active replies before cascade-deleting (top-level only)
  let cascadedReplyCount = 0;
  if (!comment.parentId) {
    const replyResult = await Comment.deleteMany({ parentId: comment._id });
    cascadedReplyCount = replyResult.deletedCount || 0;
  }

  // Hard-delete the comment itself
  await Comment.deleteOne({ _id: comment._id });

  // Decrement post commentsCount for the deleted comment + all cascaded replies
  const totalDeleted = 1 + cascadedReplyCount;
  const updates = [
    Post.findByIdAndUpdate(comment.postId, { $inc: { commentsCount: -totalDeleted } }),
  ];

  if (comment.parentId) {
    updates.push(Comment.findByIdAndUpdate(comment.parentId, { $inc: { repliesCount: -1 } }));
  }

  await Promise.all(updates);

  const response = toCommentResponse(comment, {
    currentUser,
    post,
  });

  emitPostRoomEvent(comment.postId, "comment:deleted", {
    postId: comment.postId.toString(),
    commentId: comment._id.toString(),
    comment: response,
  });

  return response;
};



export const reportComment = async ({ commentId, currentUser, reason = "" }) => {
  const comment = await loadCommentOrThrow(commentId);

  if (comment.userId?._id?.toString?.() === currentUser._id.toString()) {
    throw new AppError("You cannot report your own comment.", 400, "COMMENT_REPORT_SELF");
  }

  const alreadyReported = comment.reports.some(
    (report) => report.userId.toString() === currentUser._id.toString(),
  );

  if (alreadyReported) {
    throw new AppError("You have already reported this comment.", 409, "COMMENT_ALREADY_REPORTED");
  }

  comment.reports.push({
    userId: currentUser._id,
    reason: normalizeText(reason).slice(0, 240),
  });
  comment.reportCount = comment.reports.length;

  const savedComment = await saveCommentDocument(comment);
  const post = await loadPostOrThrow(savedComment.postId);
  const response = toCommentResponse(savedComment, {
    currentUser,
    post,
  });

  emitPostRoomEvent(savedComment.postId, "comment:updated", {
    postId: savedComment.postId.toString(),
    comment: response,
  });

  return response;
};

export const pinComment = async ({ commentId, currentUser, isPinned }) => {
  const comment = await loadCommentOrThrow(commentId);
  const post = await loadPostOrThrow(comment.postId);

  if (!canModerateComment(currentUser, post)) {
    throw new AppError("Only the post owner can pin comments.", 403, "COMMENT_PIN_FORBIDDEN");
  }

  if (comment.parentId) {
    throw new AppError("Only top-level comments can be pinned.", 400, "COMMENT_PIN_PARENT_REQUIRED");
  }

  comment.isPinned = Boolean(isPinned);
  const savedComment = await saveCommentDocument(comment);
  const response = toCommentResponse(savedComment, {
    currentUser,
    post,
  });

  emitPostRoomEvent(savedComment.postId, "comment:updated", {
    postId: savedComment.postId.toString(),
    comment: response,
  });

  return response;
};
