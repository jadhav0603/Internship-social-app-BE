import {
  blockAccount,
  changePassword,
  favouriteAccount,
  getBlockAccountSuggestions,
  getBlockedAccounts,
  getFavouriteAccountSuggestions,
  getFavouriteAccounts,
  getTimeManagementData,
  getMySettings,
  logoutFromAllSessions,
  syncTimeUsageSnapshot,
  syncTimeUsageSession,
  unfavouriteAccount,
  unblockAccount,
  updateNotificationSettings,
  updatePreferenceSettings,
  updatePrivacySettings,
  updateProfileSettings,
  updateTimeManagementSettings,
} from "../services/settingsService.js";

const sendError = (res, error, fallbackMessage) =>
  res.status(error?.statusCode || 500).json({
    success: false,
    message: error?.message || fallbackMessage,
  });

export const getAuthenticatedUserSettings = async (req, res) => {
  try {
    const data = await getMySettings(req.authUser);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to fetch settings.");
  }
};

export const updateAuthenticatedUserProfileSettings = async (req, res) => {
  try {
    const data = await updateProfileSettings(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Profile settings updated successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to update profile settings.");
  }
};

export const updateAuthenticatedUserPrivacySettings = async (req, res) => {
  try {
    const data = await updatePrivacySettings(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Privacy settings updated successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to update privacy settings.");
  }
};

export const updateAuthenticatedUserPreferenceSettings = async (req, res) => {
  try {
    const data = await updatePreferenceSettings(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "App preferences updated successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to update app preferences.");
  }
};

export const updateAuthenticatedUserNotificationSettings = async (req, res) => {
  try {
    const data = await updateNotificationSettings(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Notification settings updated successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to update notification settings.");
  }
};

export const getAuthenticatedUserTimeManagement = async (req, res) => {
  try {
    const data = await getTimeManagementData(req.authUser);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to fetch time management data.");
  }
};

export const updateAuthenticatedUserTimeManagementSettings = async (req, res) => {
  try {
    const data = await updateTimeManagementSettings(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Time management settings updated successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to update time management settings.");
  }
};

export const syncAuthenticatedUserTimeUsageSession = async (req, res) => {
  try {
    const data = await syncTimeUsageSession(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Time usage session synced successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to sync time usage session.");
  }
};

export const syncAuthenticatedUserTimeUsageSnapshot = async (req, res) => {
  try {
    const data = await syncTimeUsageSnapshot(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Time usage snapshot synced successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to sync time usage snapshot.");
  }
};

export const getAuthenticatedUserBlockedAccounts = async (req, res) => {
  try {
    const data = await getBlockedAccounts(req.authUser);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to fetch blocked accounts.");
  }
};

export const getAuthenticatedUserBlockSuggestions = async (req, res) => {
  try {
    const data = await getBlockAccountSuggestions(req.authUser, {
      q: req.query?.q,
      limit: req.query?.limit,
    });
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to fetch block suggestions.");
  }
};

export const blockAuthenticatedUserAccount = async (req, res) => {
  try {
    const data = await blockAccount(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Account blocked successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to block account.");
  }
};

export const unblockAuthenticatedUserAccount = async (req, res) => {
  try {
    const data = await unblockAccount(req.authUser, req.params.blockedAccountId);
    return res.status(200).json({
      success: true,
      message: "Account unblocked successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to unblock account.");
  }
};

export const getAuthenticatedUserFavouriteAccounts = async (req, res) => {
  try {
    const data = await getFavouriteAccounts(req.authUser);
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to fetch favourite accounts.");
  }
};

export const getAuthenticatedUserFavouriteSuggestions = async (req, res) => {
  try {
    const data = await getFavouriteAccountSuggestions(req.authUser, {
      q: req.query?.q,
      limit: req.query?.limit,
    });
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to fetch favourite suggestions.");
  }
};

export const favouriteAuthenticatedUserAccount = async (req, res) => {
  try {
    const data = await favouriteAccount(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message: "Account added to favourites successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to favourite account.");
  }
};

export const unfavouriteAuthenticatedUserAccount = async (req, res) => {
  try {
    const data = await unfavouriteAccount(req.authUser, req.params.favouriteAccountId);
    return res.status(200).json({
      success: true,
      message: "Account removed from favourites successfully.",
      data,
    });
  } catch (error) {
    return sendError(res, error, "Failed to remove favourite account.");
  }
};

export const changeAuthenticatedUserPassword = async (req, res) => {
  try {
    const result = await changePassword(req.authUser, req.body);
    return res.status(200).json({
      success: true,
      message:
        result?.mode === "created"
          ? "Password created successfully. You can now sign in using Google or email/password."
          : "Password changed successfully. Please sign in again.",
      data: result || { mode: "changed" },
    });
  } catch (error) {
    return sendError(res, error, "Failed to change password.");
  }
};

export const logoutAuthenticatedUser = async (req, res) => {
  try {
    const data = await logoutFromAllSessions(req.authUser);
    return res.status(200).json({
      success: true,
      message: "Logged out successfully.",
      data: {
        revoked: true,
        user: data,
      },
    });
  } catch (error) {
    return sendError(res, error, "Failed to logout.");
  }
};
