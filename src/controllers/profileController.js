import {
  getProfileByFirebaseUid,
  getProfileByIdentifier,
  getProfileById,
  updateProfileByFirebaseUid,
} from "../services/profileService.js";

const getAuthenticatedUid = (req) => req.user?.uid || req.authUser?.uid || "";

export const getMyProfile = async (req, res) => {
  try {
    const authUid = getAuthenticatedUid(req);
    const profile = await getProfileByFirebaseUid(authUid);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...profile,
        isOwnProfile: true,
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to load profile.",
    });
  }
};

export const getProfileByIdParam = async (req, res) => {
  try {
    const authUid = getAuthenticatedUid(req);
    const profile = await getProfileById(req.params?.userId || "", authUid);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...profile,
        isOwnProfile: profile.firebaseUid === authUid,
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to load profile.",
    });
  }
};

export const updateMyProfile = async (req, res) => {
  try {
    const updates = {};

    if (Object.prototype.hasOwnProperty.call(req.body || {}, "displayName")) {
      updates.displayName = req.body.displayName;
    }

    if (Object.prototype.hasOwnProperty.call(req.body || {}, "bio")) {
      updates.bio = req.body.bio;
    }

    if (Object.prototype.hasOwnProperty.call(req.body || {}, "about")) {
      updates.about = req.body.about;
    }

    if (Object.prototype.hasOwnProperty.call(req.body || {}, "coverImg")) {
      updates.coverImg = req.body.coverImg;
    }

    if (Object.prototype.hasOwnProperty.call(req.body || {}, "coverTheme")) {
      updates.coverTheme = req.body.coverTheme;
    }

    if (Object.prototype.hasOwnProperty.call(req.body || {}, "photoURL")) {
      updates.photoURL = req.body.photoURL;
    }

    const profile = await updateProfileByFirebaseUid(getAuthenticatedUid(req), updates);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: profile,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to update profile.",
    });
  }
};

export const getProfileByIdForViewer = async (req, res) => {
  try {
    const authUid = getAuthenticatedUid(req);
    const profile = await getProfileById(req.params?.userId || "", authUid);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...profile,
        isOwnProfile: profile.firebaseUid === authUid,
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to load profile.",
    });
  }
};

export const getUserProfile = async (req, res) => {
  try {
    const authUid = getAuthenticatedUid(req);
    const profile = await getProfileByIdentifier(req.params?.identifier, authUid);

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...profile,
        isOwnProfile: profile.firebaseUid === authUid,
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to load profile.",
    });
  }
};
