import dotenv from "dotenv";
dotenv.config();

const parseNumber = (value, fallback) => {
  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : fallback;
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
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
  cloudinaryUploadFolder: process.env.CLOUDINARY_UPLOAD_FOLDER || "social-app/posts",
  cloudinaryChatFolder: process.env.CLOUDINARY_CHAT_FOLDER || "social-app/chat",
  profilePicturesFolder: process.env.PROFILE_PICTURES || "profile_pictures",
};

export default env;
