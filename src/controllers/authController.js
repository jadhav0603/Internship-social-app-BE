import {
  getUserProfileByFirebaseUid,
  syncFirebaseUser,
  updateUserFcmToken,
} from "../services/authService.js";

export const syncAuthenticatedUser = async (req, res) => {
  try {
    const user = await syncFirebaseUser(req.authUser, {
      displayName: req.body?.displayName,
      fcmToken: req.body?.fcmToken,
    });

    return res.status(200).json({
      success: true,
      message: "User synced successfully.",
      data: user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to sync user.",
    });
  }
};

export const updateAuthenticatedUserFcmToken = async (req, res) => {
  try {
    const user = await updateUserFcmToken(req.authUser.uid, req.body?.fcmToken);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found in database.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "FCM token updated successfully.",
      data: user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to update FCM token.",
    });
  }
};

export const getAuthenticatedUser = async (req, res) => {
  try {
    const user = await getUserProfileByFirebaseUid(req.authUser.uid);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found in database.",
      });
    }

    return res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch user profile.",
    });
  }
};
