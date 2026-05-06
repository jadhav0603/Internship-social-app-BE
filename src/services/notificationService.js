import admin from "firebase-admin";
import User from "../models/userModel.js";
import { initializeFirebaseAdmin, isFirebaseAdminConfigured } from "../config/firebaseAdmin.js";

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

    await admin.messaging().send({
      token: user.fcmToken,
      notification: {
        title,
        body,
      },
      data,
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
