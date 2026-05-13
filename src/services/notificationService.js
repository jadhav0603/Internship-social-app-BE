import admin from "firebase-admin";
import User from "../models/userModel.js";
import { initializeFirebaseAdmin, isFirebaseAdminConfigured } from "../config/firebaseAdmin.js";
import { createNotification } from "../repositories/notificationRepository.js";

// ─── Push notification (raw FCM) ──────────────────────────────────────────────

export const sendPushToUser = async ({ userId, title, body, data = {} }) => {
  try {
    if (!isFirebaseAdminConfigured()) {
      return { success: false, reason: "firebase_not_configured" };
    }

    const user = await User.findById(userId).select("fcmToken");
    if (!user || !user.fcmToken) {
      return { success: false, reason: "missing_fcm_token" };
    }

    initializeFirebaseAdmin();

    // Ensure all data values are strings (FCM requirement)
    const safeData = Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, String(v ?? "")]),
    );

    await admin.messaging().send({
      token: user.fcmToken,
      notification: { title, body },
      data: safeData,
    });

    return { success: true };
  } catch (error) {
    return {
      success: false,
      reason: "send_failed",
      message: error.message || "Failed to send push notification.",
    };
  }
};

// ─── Combined: persist to DB + push ───────────────────────────────────────────

/**
 * Save a notification to the DB and send a push notification.
 * Gracefully handles FCM failures without throwing.
 *
 * @param {object} opts
 * @param {string} opts.recipientId   – MongoDB ObjectId string of the recipient
 * @param {string} opts.actorId       – MongoDB ObjectId string of the actor
 * @param {string} opts.type          – NOTIFICATION_TYPE value
 * @param {string} [opts.postId]
 * @param {string} [opts.commentId]
 * @param {string} [opts.requestId]
 * @param {string} opts.title         – Push notification title
 * @param {string} opts.body          – Push notification body
 * @param {object} [opts.data]        – Extra push data payload
 */
export const createAndPushNotification = async ({
  recipientId,
  actorId,
  type,
  postId = null,
  commentId = null,
  requestId = null,
  title,
  body,
  data = {},
}) => {
  // 1. Persist to DB (fire-and-forget style; don't let it block or throw)
  try {
    await createNotification({ recipientId, actorId, type, postId, commentId, requestId });
  } catch (dbError) {
    console.warn("Failed to persist notification to DB:", dbError.message || dbError);
  }

  // 2. Send push notification
  const pushResult = await sendPushToUser({
    userId: recipientId,
    title,
    body,
    data: { type, ...data },
  });

  if (!pushResult.success && pushResult.reason !== "firebase_not_configured") {
    console.warn(`Push notification failed [${type}]:`, pushResult.message || pushResult.reason);
  }

  return pushResult;
};
