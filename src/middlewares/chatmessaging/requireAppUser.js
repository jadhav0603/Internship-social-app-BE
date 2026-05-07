import { ensureDatabaseConnection, isDatabaseReady } from "../../config/database.js";
import User from "../../models/userModel.js";

export const requireAppUser = async (req, res, next) => {
  try {
    const firebaseUid = req.authUser?.uid;

    if (!firebaseUid) {
      return res.status(401).json({
        success: false,
        message: "Missing authenticated user context.",
      });
    }

    if (!isDatabaseReady()) {
      await ensureDatabaseConnection();
    }

    const user = await User.findOne({ firebaseUid });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User profile not found in database. Please sync the user first.",
      });
    }

    req.currentUser = user;
    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to resolve authenticated user.",
    });
  }
};
