import Comment from "../models/commentModel.js";
import Post from "../models/postModel.js";
import {
  buildLikeSummaryMap,
  countLikesForTarget,
  createLikeDocument,
  deleteLikeDocument,
  findLike,
  getLikeSummaryForTarget,
  listLikeNamesForTarget,
  listLikedUserIdsForTarget,
  listLikedUsersForTarget,
  listLikesForTarget,
} from "../repositories/reactionRepository.js";
import { emitPostRoomEvent } from "../socket/commentSocket.js";
import { createAndPushNotification } from "./notificationService.js";
import { NOTIFICATION_TYPE } from "../models/notificationModel.js";
import { AppError, isDuplicateKeyError, parsePagination, toObjectId } from "../utils/errors.js";

const normalizeText = (value = "") => String(value || "").trim();

const normalizeTargetType = (targetType) => {
  const normalizedTargetType = normalizeText(targetType).toLowerCase();

  if (!["post", "comment"].includes(normalizedTargetType)) {
    throw new AppError("targetType must be either post or comment.", 400, "INVALID_TARGET_TYPE");
  }

  return normalizedTargetType;
};

const toLikeUser = (user) => ({
  id: user?._id?.toString?.() || "",
  firebaseUid: user?.firebaseUid || "",
  displayName: user?.displayName || user?.email || "User",
  email: user?.email || "",
  photoURL: user?.photoURL || "",
  isVerified: Boolean(user?.emailVerified),
});

const toLikedUserPreview = (user) => ({
  id: user?._id?.toString?.() || "",
  name: user?.displayName || user?.email || "User",
  photoURL: user?.photoURL || "",
});

const toLikeResponse = (like) => ({
  id: like._id.toString(),
  targetType: like.targetType,
  targetId: like.targetId.toString(),
  user: like.userId?._id ? toLikeUser(like.userId) : null,
  userId: like.userId?._id?.toString?.() || like.userId?.toString?.() || "",
  createdAt: like.createdAt,
  updatedAt: like.updatedAt,
});

const buildSummaryWithNames = async ({ targetType, targetId, currentUserId }) => {
  const [likeSummary, likedUserNames, likedUsers] = await Promise.all([
    getLikeSummaryForTarget({
      targetType,
      targetId,
      currentUserId,
    }),
    listLikeNamesForTarget({
      targetType,
      targetId,
      limit: targetType === "post" ? 8 : 5,
    }),
    listLikedUsersForTarget({
      targetType,
      targetId,
      skip: 0,
      limit: targetType === "post" ? 20 : 10,
    }),
  ]);

  return {
    ...likeSummary,
    likedUserNames,
    likedUsers: likedUsers.map(toLikedUserPreview),
  };
};

const getPostOwnerId = (post) =>
  post?.author?.toString?.() || "";

const getPostOwnerById = async (postId) => {
  const post = await Post.findById(postId).select("author userId firebaseUid isActive");

  if (!post || post.isActive === false) {
    return "";
  }

  return getPostOwnerId(post);
};

const syncTargetLikesCount = async ({ targetType, targetId }) => {
  const [totalLikes, likedUserIds] = await Promise.all([
    countLikesForTarget({
      targetType,
      targetId,
    }),
    listLikedUserIdsForTarget({
      targetType,
      targetId,
    }),
  ]);

  if (targetType === "post") {
    await Post.findByIdAndUpdate(targetId, {
      $set: {
        likesCount: totalLikes,
        likedUsers: likedUserIds,
      },
    });
  } else {
    await Comment.findByIdAndUpdate(targetId, {
      $set: {
        likesCount: totalLikes,
        likedUsers: likedUserIds,
      },
    });
  }

  return {
    totalLikes,
    likedUserIds,
  };
};

const loadReactionTarget = async ({ targetType, targetId }) => {
  const normalizedTargetType = normalizeTargetType(targetType);
  const normalizedTargetId = toObjectId(targetId, "targetId");

  if (normalizedTargetType === "post") {
    const post = await Post.findById(normalizedTargetId).select(
      "author userId firebaseUid likesCount commentsCount isActive createdAt",
    );

    if (!post || post.isActive === false) {
      throw new AppError("Post not found.", 404, "POST_NOT_FOUND");
    }

    return {
      targetType: normalizedTargetType,
      targetId: normalizedTargetId,
      target: post,
      postId: post._id.toString(),
      ownerId: getPostOwnerId(post),
      postOwnerId: getPostOwnerId(post),
    };
  }

  const comment = await Comment.findById(normalizedTargetId).populate({
    path: "userId",
    select: "displayName email photoURL firebaseUid emailVerified",
  });

  if (!comment) {
    throw new AppError("Comment not found.", 404, "COMMENT_NOT_FOUND");
  }

  if (comment.isDeleted || comment.isHidden) {
    throw new AppError("This comment is not available for reactions.", 409, "COMMENT_NOT_REACTABLE");
  }

  const postOwnerId = await getPostOwnerById(comment.postId);

  return {
    targetType: normalizedTargetType,
    targetId: normalizedTargetId,
    target: comment,
    postId: comment.postId.toString(),
    ownerId: comment.userId?._id?.toString?.() || "",
    postOwnerId,
  };
};

const buildRealtimePayload = async ({
  targetType,
  targetId,
  postId,
  actor,
  like,
  action,
}) => {
  const summary = await buildSummaryWithNames({
    targetType,
    targetId,
    currentUserId: actor._id,
  });

  return {
    targetType,
    targetId: targetId.toString(),
    postId,
    action,
    actor: toLikeUser(actor),
    like: like ? toLikeResponse(like) : null,
    likeSummary: summary,
  };
};

const emitLikeEvent = ({
  targetType,
  postId,
  action,
  payload,
}) => {
  if (targetType === "comment") {
    emitPostRoomEvent(postId, action === "removed" ? "comment:unliked" : "comment:liked", payload);
    return;
  }

  emitPostRoomEvent(postId, action === "removed" ? "post:unliked" : "post:liked", payload);
};

const sendLikeNotification = async ({
  targetType,
  ownerId,
  postOwnerId,
  targetId,
  postId,
  actor,
}) => {
  const actorId = actor._id.toString();
  const recipients =
    targetType === "comment"
      ? Array.from(new Set([ownerId, postOwnerId].filter(Boolean)))
      : Array.from(new Set([postOwnerId || ownerId].filter(Boolean)));

  if (recipients.length === 0) {
    return;
  }

  await Promise.allSettled(
    recipients
      .filter((recipientId) => recipientId && recipientId !== actorId)
      .map(async (recipientId) => {
        const isCommentOwner = recipientId === ownerId;
        const notifType =
          targetType === "post"
            ? NOTIFICATION_TYPE.LIKE_POST
            : NOTIFICATION_TYPE.LIKE_COMMENT;
        const title =
          targetType === "post"
            ? "New post like"
            : isCommentOwner
              ? "New comment like"
              : "New activity on your post";
        const body =
          targetType === "post"
            ? `${actor.displayName || actor.email || "Someone"} liked your post.`
            : isCommentOwner
              ? `${actor.displayName || actor.email || "Someone"} liked your comment.`
              : `${actor.displayName || actor.email || "Someone"} liked a comment on your post.`;

        await createAndPushNotification({
          recipientId,
          actorId,
          type: notifType,
          postId: postId || null,
          commentId: targetType === "comment" ? targetId.toString() : null,
          title,
          body,
          data: {
            postId: postId || "",
            targetId: targetId.toString(),
            actorId,
          },
        });
      }),
  );
};

export const likeTarget = async ({
  currentUser,
  targetType,
  targetId,
}) => {
  const targetInfo = await loadReactionTarget({ targetType, targetId });

  const existingLike = await findLike({
    targetType: targetInfo.targetType,
    targetId: targetInfo.targetId,
    userId: currentUser._id,
  });

  if (existingLike) {
    const payload = await buildRealtimePayload({
      targetType: targetInfo.targetType,
      targetId: targetInfo.targetId,
      postId: targetInfo.postId,
      actor: currentUser,
      like: existingLike,
      action: "noop",
    });

    return {
      like: toLikeResponse(existingLike),
      likeSummary: payload.likeSummary,
      wasCreated: false,
      alreadyLiked: true,
    };
  }

  let savedLike;

  try {
    savedLike = await createLikeDocument({
      targetType: targetInfo.targetType,
      targetId: targetInfo.targetId,
      userId: currentUser._id,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const duplicateLike = await findLike({
        targetType: targetInfo.targetType,
        targetId: targetInfo.targetId,
        userId: currentUser._id,
      });

      if (duplicateLike) {
        await duplicateLike.populate({
          path: "userId",
          select: "displayName email photoURL firebaseUid emailVerified",
        });

        const payload = await buildRealtimePayload({
          targetType: targetInfo.targetType,
          targetId: targetInfo.targetId,
          postId: targetInfo.postId,
          actor: currentUser,
          like: duplicateLike,
          action: "noop",
        });

        return {
          like: toLikeResponse(duplicateLike),
          likeSummary: payload.likeSummary,
          wasCreated: false,
          alreadyLiked: true,
        };
      }
    }

    throw error;
  }

  await syncTargetLikesCount({
    targetType: targetInfo.targetType,
    targetId: targetInfo.targetId,
  });

  await savedLike.populate({
    path: "userId",
    select: "displayName email photoURL firebaseUid emailVerified",
  });

  const payload = await buildRealtimePayload({
    targetType: targetInfo.targetType,
    targetId: targetInfo.targetId,
    postId: targetInfo.postId,
    actor: currentUser,
    like: savedLike,
    action: "created",
  });

  emitLikeEvent({
    targetType: targetInfo.targetType,
    postId: targetInfo.postId,
    action: "created",
    payload,
  });

  await sendLikeNotification({
    targetType: targetInfo.targetType,
    ownerId: targetInfo.ownerId,
    postOwnerId: targetInfo.postOwnerId,
    targetId: targetInfo.targetId,
    postId: targetInfo.postId,
    actor: currentUser,
  });

  return {
    like: toLikeResponse(savedLike),
    likeSummary: payload.likeSummary,
    wasCreated: true,
    alreadyLiked: false,
  };
};

export const toggleLikeByTarget = async ({
  currentUser,
  targetType,
  targetId,
}) => {
  const targetInfo = await loadReactionTarget({
    targetType,
    targetId,
  });
  const normalizedTargetType = targetInfo.targetType;
  const normalizedTargetId = targetInfo.targetId;
  const postIdForToggle = targetInfo.postId;

  const removedLike = await deleteLikeDocument({
    targetType: normalizedTargetType,
    targetId: normalizedTargetId,
    userId: currentUser._id,
  });

  if (removedLike) {
    await syncTargetLikesCount({
      targetType: normalizedTargetType,
      targetId: normalizedTargetId,
    });

    const payload = await buildRealtimePayload({
      targetType: normalizedTargetType,
      targetId: normalizedTargetId,
      postId: postIdForToggle,
      actor: currentUser,
      like: null,
      action: "removed",
    });

    emitLikeEvent({
      targetType: normalizedTargetType,
      postId: postIdForToggle,
      action: "removed",
      payload,
    });

    return {
      like: {
        targetType: normalizedTargetType,
        targetId: normalizedTargetId.toString(),
      },
      likeSummary: payload.likeSummary,
      removed: true,
      action: "unliked",
    };
  }

  try {
    const result = await likeTarget({
      currentUser,
      targetType: normalizedTargetType,
      targetId: normalizedTargetId,
    });

    return {
      ...result,
      action: "liked",
    };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const duplicateLike = await deleteLikeDocument({
        targetType: normalizedTargetType,
        targetId: normalizedTargetId,
        userId: currentUser._id,
      });

      if (duplicateLike) {
        await syncTargetLikesCount({
          targetType: normalizedTargetType,
          targetId: normalizedTargetId,
        });

        const payload = await buildRealtimePayload({
          targetType: normalizedTargetType,
          targetId: normalizedTargetId,
          postId: postIdForToggle,
          actor: currentUser,
          like: null,
          action: "removed",
        });

        emitLikeEvent({
          targetType: normalizedTargetType,
          postId: postIdForToggle,
          action: "removed",
          payload,
        });

        return {
          like: {
            targetType: normalizedTargetType,
            targetId: normalizedTargetId.toString(),
          },
          likeSummary: payload.likeSummary,
          removed: true,
          action: "unliked",
        };
      }
    }

    throw error;
  }
};

export const unlikeTarget = async ({
  currentUser,
  targetType,
  targetId,
}) => {
  const normalizedTargetType = normalizeTargetType(targetType);
  const normalizedTargetId = toObjectId(targetId, "targetId");

  const existingLike = await deleteLikeDocument({
    targetType: normalizedTargetType,
    targetId: normalizedTargetId,
    userId: currentUser._id,
  });

  if (!existingLike) {
    return {
      like: null,
      likeSummary: await buildSummaryWithNames({
        targetType: normalizedTargetType,
        targetId: normalizedTargetId,
        currentUserId: currentUser._id,
      }),
      removed: false,
    };
  }
  await syncTargetLikesCount({
    targetType: normalizedTargetType,
    targetId: normalizedTargetId,
  });

  let postId = normalizedTargetId.toString();

  if (normalizedTargetType === "comment") {
    const comment = await Comment.findById(normalizedTargetId).select("postId");

    if (!comment) {
      throw new AppError("Comment not found.", 404, "COMMENT_NOT_FOUND");
    }

    postId = comment.postId.toString();
  }

  const payload = await buildRealtimePayload({
    targetType: normalizedTargetType,
    targetId: normalizedTargetId,
    postId,
    actor: currentUser,
    like: null,
    action: "removed",
  });

  emitLikeEvent({
    targetType: normalizedTargetType,
    postId,
    action: "removed",
    payload,
  });

  return {
    like: {
      targetType: normalizedTargetType,
      targetId: normalizedTargetId.toString(),
    },
    likeSummary: payload.likeSummary,
    removed: true,
  };
};

export const listTargetLikes = async ({
  currentUser,
  targetType,
  targetId,
  query = {},
}) => {
  const targetInfo = await loadReactionTarget({ targetType, targetId });
  const pagination = parsePagination(query.page, query.limit, {
    defaultLimit: 20,
    maxLimit: 50,
  });

  const [items, total, summary] = await Promise.all([
    listLikesForTarget({
      targetType: targetInfo.targetType,
      targetId: targetInfo.targetId,
      skip: pagination.skip,
      limit: pagination.limit,
    }),
    countLikesForTarget({
      targetType: targetInfo.targetType,
      targetId: targetInfo.targetId,
    }),
    buildSummaryWithNames({
      targetType: targetInfo.targetType,
      targetId: targetInfo.targetId,
      currentUserId: currentUser._id,
    }),
  ]);

  return {
    targetType: targetInfo.targetType,
    targetId: targetInfo.targetId.toString(),
    likeSummary: summary,
    likedUsers: summary.likedUsers,
    items: items.map(toLikeResponse),
    page: pagination.page,
    limit: pagination.limit,
    total,
    hasMore: pagination.skip + items.length < total,
  };
};

export const listLikesForPostComments = async ({
  currentUser,
  commentIds,
}) =>
  buildLikeSummaryMap({
    targetType: "comment",
    targetIds: commentIds,
    currentUserId: currentUser?._id || null,
  });
