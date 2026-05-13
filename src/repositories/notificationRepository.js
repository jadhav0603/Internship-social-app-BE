import mongoose from "mongoose";
import Notification from "../models/notificationModel.js";

/**
 * Create a new notification document.
 * Skips silently if actor === recipient (no self-notifications).
 */
export const createNotification = async ({
  recipientId,
  actorId,
  type,
  postId = null,
  commentId = null,
  requestId = null,
}) => {
  const recipientStr = recipientId?.toString?.();
  const actorStr = actorId?.toString?.();

  if (!recipientStr || !actorStr || recipientStr === actorStr) {
    return null;
  }

  const doc = await Notification.create({
    recipientId: new mongoose.Types.ObjectId(recipientStr),
    actorId: new mongoose.Types.ObjectId(actorStr),
    type,
    postId: postId ? new mongoose.Types.ObjectId(postId.toString()) : null,
    commentId: commentId ? new mongoose.Types.ObjectId(commentId.toString()) : null,
    requestId: requestId ? new mongoose.Types.ObjectId(requestId.toString()) : null,
    isRead: false,
  });

  return doc;
};

/**
 * List notifications for a recipient, newest first, paginated.
 * Populates actor name/avatar for display.
 */
export const listNotificationsForUser = async ({ recipientId, skip, limit }) => {
  const docs = await Notification.find({ recipientId })
    // Strict reverse-chronological order across all notification types.
    // `_id` is used as a deterministic tie-breaker when createdAt is equal.
    .sort({ createdAt: -1, _id: -1 })
    .skip(skip)
    .limit(limit)
    .populate("actorId", "displayName email photoURL profileImage googlePhotoURL firebaseUid")
    .lean();

  return docs;
};

/**
 * Count total notifications for a user.
 */
export const countNotificationsForUser = async ({ recipientId }) =>
  Notification.countDocuments({ recipientId });

/**
 * Count unread notifications for a user.
 */
export const countUnreadForUser = async ({ recipientId }) =>
  Notification.countDocuments({ recipientId, isRead: false });

/**
 * Mark a single notification as read (only if it belongs to the recipient).
 */
export const markOneRead = async ({ notificationId, recipientId }) =>
  Notification.findOneAndUpdate(
    { _id: notificationId, recipientId },
    { $set: { isRead: true } },
    { new: true },
  );

/**
 * Mark all notifications as read for a user.
 */
export const markAllReadForUser = async ({ recipientId }) =>
  Notification.updateMany({ recipientId, isRead: false }, { $set: { isRead: true } });

/**
 * Convert an existing friend_request notification to friend_accepted.
 * Used for the receiver who accepted the request so the same request card can
 * transition to a "you are now friends" state.
 */
export const promoteFriendRequestNotificationToAccepted = async ({ recipientId, requestId }) => {
  if (!recipientId || !requestId) {
    return null;
  }

  return Notification.findOneAndUpdate(
    {
      recipientId,
      requestId,
      type: "friend_request",
    },
    {
      $set: {
        type: "friend_accepted",
        isRead: false,
      },
    },
    {
      sort: { createdAt: -1 },
      new: true,
    },
  );
};

/**
 * Remove friend request related notifications for a request id.
 * Used when an outgoing pending request is cancelled by sender.
 */
export const deleteFriendRequestNotificationsByRequestId = async ({ requestId }) => {
  if (!requestId) {
    return { deletedCount: 0 };
  }

  return Notification.deleteMany({
    requestId,
    type: { $in: ["friend_request", "friend_accepted"] },
  });
};
