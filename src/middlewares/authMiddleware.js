import { verifyFirebaseToken } from "../config/firebaseAdmin.js";
import { extractFirebaseToken } from "../utils/authToken.js";

export const requireFirebaseAuth = async (req, res, next) => {
  try {
    const token =
      extractFirebaseToken(req.headers.authorization) ||
      extractFirebaseToken(req.headers.Authorization) ||
      extractFirebaseToken(req.headers["x-firebase-token"]) ||
      extractFirebaseToken(req.query?.token) ||
      extractFirebaseToken(req.body?.token);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Missing Firebase ID token.",
      });
    }

    const decodedToken = await verifyFirebaseToken(token);
    req.authUser = decodedToken;
    next();
  } catch (error) {
    const isConfigError = error.message === "Firebase Admin is not configured on the backend.";
    console.error("Firebase token verification failed:", {
      code: error?.code || "",
      message: error?.message || "Unknown Firebase auth error.",
    });

    return res.status(isConfigError ? 503 : 401).json({
      success: false,
      message: isConfigError
        ? error.message
        : "Invalid or expired Firebase ID token. Ensure you are sending a Firebase ID token from the same project and paste it as a clean Bearer token.",
    });
  }
};

export const optionalFirebaseAuth = async (req, res, next) => {
  try {
    const token =
      extractFirebaseToken(req.headers.authorization) ||
      extractFirebaseToken(req.headers.Authorization) ||
      extractFirebaseToken(req.headers["x-firebase-token"]) ||
      extractFirebaseToken(req.query?.token) ||
      extractFirebaseToken(req.body?.token);

    if (!token) {
      return next();
    }

    const decodedToken = await verifyFirebaseToken(token);
    req.authUser = decodedToken;
    return next();
  } catch (error) {
    console.warn("Optional Firebase auth skipped for request:", error.message);
    req.authUser = undefined;
    return next();
  }
};
