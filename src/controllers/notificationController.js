import {
  countNotificationsForUser,
  countUnreadForUser,
  listNotificationsForUser,
  markAllReadForUser,
  markOneRead,
} from "../repositories/notificationRepository.js";
import User from "../models/userModel.js";
import { parsePagination, toObjectId } from "../utils/errors.js";

const findUserByFirebaseUid = async (firebaseUid) => {
  const user = await User.findOne({ firebaseUid }).select("_id");
  if (!user) {
    throw { statusCode: 404, message: "User not found." };
  }
  return user;
};

const getNotificationCategory = (type) => {
  if (["friend_request", "friend_accepted"].includes(type)) {
    return "friend_request";
  }

  return "interaction";
};

const getNotificationCta = (type) => {
  if (["friend_request", "friend_accepted"].includes(type)) {
    return "view_profile";
  }

  return "view_post";
};

const toNotificationResponse = (doc) => {
  const actor = doc.actorId;

  return {
    id: doc._id.toString(),
    type: doc.type,
    isRead: doc.isRead,
    postId: doc.postId?.toString() || null,
    commentId: doc.commentId?.toString() || null,
    requestId: doc.requestId?.toString() || null,
    category: getNotificationCategory(doc.type),
    cta: getNotificationCta(doc.type),
    actor: actor
      ? {
          id: actor._id?.toString() || "",
          displayName: actor.displayName || actor.email || "User",
          photoURL:
            actor.profileImage ||
            actor.photoURL ||
            actor.googlePhotoURL ||
            "",
          firebaseUid: actor.firebaseUid || "",
        }
      : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

// GET /notifications
export const listNotifications = async (req, res) => {
  try {
    const user = await findUserByFirebaseUid(req.authUser.uid);
    const { page, limit, skip } = parsePagination(req.query?.page, req.query?.limit, {
      defaultLimit: 20,
      maxLimit: 50,
    });

    const [items, total] = await Promise.all([
      listNotificationsForUser({ recipientId: user._id, skip, limit }),
      countNotificationsForUser({ recipientId: user._id }),
    ]);

    return res.status(200).json({
      success: true,
      message: "Notifications fetched successfully.",
      data: {
        items: items.map(toNotificationResponse),
        page,
        limit,
        total,
        hasMore: skip + items.length < total,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Something went wrong.",
    });
  }
};

// GET /notifications/unread-count
export const getUnreadCount = async (req, res) => {
  try {
    const user = await findUserByFirebaseUid(req.authUser.uid);
    const count = await countUnreadForUser({ recipientId: user._id });

    return res.status(200).json({
      success: true,
      message: "Unread count fetched.",
      data: { count },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Something went wrong.",
    });
  }
};

// PATCH /notifications/:notificationId/read
export const markNotificationRead = async (req, res) => {
  try {
    const user = await findUserByFirebaseUid(req.authUser.uid);
    const notificationId = toObjectId(req.params.notificationId, "notificationId");

    const updated = await markOneRead({ notificationId, recipientId: user._id });

    if (!updated) {
      return res.status(404).json({ success: false, message: "Notification not found." });
    }

    return res.status(200).json({
      success: true,
      message: "Notification marked as read.",
      data: toNotificationResponse(updated),
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Something went wrong.",
    });
  }
};

// PATCH /notifications/read-all
export const markAllNotificationsRead = async (req, res) => {
  try {
    const user = await findUserByFirebaseUid(req.authUser.uid);
    await markAllReadForUser({ recipientId: user._id });

    return res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
      data: null,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Something went wrong.",
    });
  }
};
