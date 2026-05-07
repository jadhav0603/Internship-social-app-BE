import { verifyFirebaseToken } from "../config/firebaseAdmin.js";

const getBearerToken = (authorizationHeader = "") => {
  if (!authorizationHeader.startsWith("Bearer ")) {
    return "";
  }

  return authorizationHeader.slice(7).trim();
};

export const requireFirebaseAuth = async (req, res, next) => {
  try {
    const token = getBearerToken(req.headers.authorization);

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
    return res.status(isConfigError ? 503 : 401).json({
      success: false,
      message: isConfigError ? error.message : "Invalid or expired Firebase ID token.",
    });
  }
};

export const optionalFirebaseAuth = async (req, res, next) => {
  try {
    const token = getBearerToken(req.headers.authorization);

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
