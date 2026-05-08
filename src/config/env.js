import dotenv from "dotenv";
dotenv.config();

const parseNumber = (value, fallback) => {
  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : fallback;
};

const parseBoolean = (value, fallback = false) => {
  if (typeof value !== "string") {
    return fallback;
  }

  if (value.toLowerCase() === "true") {
    return true;
  }

  if (value.toLowerCase() === "false") {
    return false;
  }

  return fallback;
};

const parseCsv = (value, fallback = []) => {
  if (typeof value !== "string") {
    return fallback;
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
};

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: parseNumber(process.env.PORT, 5000),
  socketHost: process.env.SOCKET_HOST || "0.0.0.0",
  socketPingTimeout: parseNumber(process.env.SOCKET_PING_TIMEOUT, 20000),
  socketPingInterval: parseNumber(process.env.SOCKET_PING_INTERVAL, 25000),
  socketConnectTimeout: parseNumber(process.env.SOCKET_CONNECT_TIMEOUT, 20000),
  socketCorsOrigins: process.env.SOCKET_CORS_ORIGINS || "*",
  mongoUri: process.env.MONGO_URI || "",
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || "",
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL || "",
  firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY || "",
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: parseNumber(process.env.SMTP_PORT, 465),
  smtpSecure: parseBoolean(process.env.SMTP_SECURE, true),
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  smtpFrom: process.env.SMTP_FROM || "",
  signupOtpSecret: process.env.SIGNUP_OTP_SECRET || "",
  signupOtpExpiresMinutes: parseNumber(process.env.SIGNUP_OTP_EXPIRES_MINUTES, 10),
  signupOtpResendCooldownSeconds: parseNumber(process.env.SIGNUP_OTP_RESEND_COOLDOWN_SECONDS, 60),
  signupOtpMaxAttempts: parseNumber(process.env.SIGNUP_OTP_MAX_ATTEMPTS, 5),
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
  cloudinaryUploadFolder: process.env.CLOUDINARY_UPLOAD_FOLDER || "social-app/posts",
  cloudinaryChatFolder: process.env.CLOUDINARY_CHAT_FOLDER || "social-app/chat",
  profilePicturesFolder: process.env.PROFILE_PICTURES || "profile_pictures",
  commentRateLimitWindowMs: parseNumber(process.env.COMMENT_RATE_LIMIT_WINDOW_MS, 60_000),
  commentRateLimitMax: parseNumber(process.env.COMMENT_RATE_LIMIT_MAX, 8),
  commentAutoHideReports: parseNumber(process.env.COMMENT_AUTO_HIDE_REPORTS, 5),
  commentBlockedWords: parseCsv(process.env.COMMENT_BLOCKED_WORDS, []),
};

export default env;
