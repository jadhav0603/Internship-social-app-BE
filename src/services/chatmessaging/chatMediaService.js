import path from "path";
import cloudinary, { isCloudinaryConfigured } from "../../config/cloudinary.js";
import env from "../../config/env.js";

const getFileExtension = (fileName = "", mimeType = "") => {
  const fromFileName = path.extname(fileName || "").replace(".", "").trim();
  if (fromFileName) {
    return fromFileName;
  }

  const mimeExtension = mimeType.split("/")[1];
  return mimeExtension ? mimeExtension.trim() : "jpg";
};

const getAttachmentKind = (resourceType = "", mimeType = "") => {
  if (resourceType === "video" || mimeType.startsWith("video/")) {
    return "video";
  }

  if (resourceType === "raw" || mimeType.startsWith("application/") || mimeType.startsWith("audio/")) {
    return "file";
  }

  return "image";
};

const uploadSingleMedia = (file, currentUserId) =>
  new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: env.cloudinaryChatFolder || "social-app/chat",
        resource_type: "auto",
        public_id: `${currentUserId}-${Date.now()}-${Math.round(
          Math.random() * 100000,
        )}`,
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error("Media upload failed."));
          return;
        }

        const mimeType = file.mimetype || "application/octet-stream";
        const attachmentKind = getAttachmentKind(result.resource_type || "", mimeType);
        const isVideo = attachmentKind === "video";

        resolve({
          kind: attachmentKind,
          url: result.secure_url,
          thumbnailUrl: isVideo
              ? cloudinary.url(result.public_id, {
                  resource_type: "video",
                  secure: true,
                  format: "jpg",
                  start_offset: "0",
                })
              : attachmentKind === "image"
              ? result.secure_url
              : "",
          mimeType,
          fileName:
            file.originalname ||
            `file-${Date.now()}.${getFileExtension("", mimeType)}`,
          size: Number(file.size || result.bytes || 0),
          width: Number(result.width || 0) || null,
          height: Number(result.height || 0) || null,
          duration: Number(result.duration || 0) || null,
          publicId: result.public_id,
          resourceType: result.resource_type || "image",
        });
      },
    );

    uploadStream.end(file.buffer);
  });

export const uploadChatImages = async (currentUser, files = []) => {
  if (!isCloudinaryConfigured()) {
    throw new Error(
      "Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
    );
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("At least one media file is required.");
  }

  return Promise.all(
    files.map(file => uploadSingleMedia(file, currentUser._id.toString())),
  );
};
