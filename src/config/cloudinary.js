import { v2 as cloudinary } from "cloudinary";
import env from "./env.js";

const cloudinaryConfig = {
  cloud_name: env.cloudinaryCloudName || process.env.CLOUDINARY_CLOUD_NAME || "",
  api_key: env.cloudinaryApiKey || process.env.CLOUDINARY_API_KEY || "",
  api_secret: env.cloudinaryApiSecret || process.env.CLOUDINARY_API_SECRET || "",
};

export const isCloudinaryConfigured = () =>
  Boolean(
    cloudinaryConfig.cloud_name &&
      cloudinaryConfig.api_key &&
      cloudinaryConfig.api_secret,
  );

if (isCloudinaryConfigured()) {
  cloudinary.config({
    ...cloudinaryConfig,
    secure: true,
  });
}

/**
 * For compatibility with existing services like uploadService.js
 */
export const getCloudinary = () => {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary is not configured on the backend.");
  }
  return cloudinary;
};

/**
 * For compatibility with existing services
 */
export const ensureCloudinaryConfigured = () => {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary is not configured on the backend.");
  }
};

export default cloudinary;
