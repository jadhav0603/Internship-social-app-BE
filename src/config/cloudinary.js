import { v2 as cloudinary } from "cloudinary";
import env from "./env.js";

let isConfigured = false;

const ensureCloudinaryConfigured = () => {
  if (!env.cloudinaryCloudName || !env.cloudinaryApiKey || !env.cloudinaryApiSecret) {
    throw new Error("Cloudinary is not configured on the backend.");
  }
};

export const getCloudinary = () => {
  ensureCloudinaryConfigured();

  if (!isConfigured) {
    cloudinary.config({
      cloud_name: env.cloudinaryCloudName,
      api_key: env.cloudinaryApiKey,
      api_secret: env.cloudinaryApiSecret,
      secure: true,
    });
    isConfigured = true;
  }

  return cloudinary;
};

export { ensureCloudinaryConfigured };
