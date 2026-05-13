// import crypto from "crypto";
import { Readable } from "stream";
import { getCloudinary } from "../config/cloudinary.js";
import env from "../config/env.js";


const ensureCloudinaryConfigured = () => {
  if (!env.cloudinaryCloudName || !env.cloudinaryApiKey || !env.cloudinaryApiSecret) {
    throw new Error("Cloudinary is not configured on the backend.");
  }
};

const getUserPostsFolder = (firebaseUid) =>
  `${env.cloudinaryUploadFolder}/${env.userPostsFolder}/${firebaseUid}`;

const getUploadFolder = (firebaseUid, uploadType) => {
  if (uploadType === "post_media") {
    return getUserPostsFolder(firebaseUid);
  }

  return `${env.cloudinaryUploadFolder}/${firebaseUid}`;
};

const getProfileAssetPublicId = (uploadType) => {
  if (uploadType === "profile_picture") {
    return "profile_photo";
  }

  if (uploadType === "profile_cover") {
    return "profile_cover";
  }

  return "";
};

const getPlayableVideoUrl = (cloudinary, publicId) =>
  cloudinary.url(publicId, {
    resource_type: "video",
    secure: true,
    format: "mp4",
    transformation: [{ video_codec: "h264", quality: "auto:good" }],
  });

export const uploadMediaFile = async ({ file, firebaseUid, uploadType = "post_media" }) => {
  ensureCloudinaryConfigured();

  if (!file?.buffer?.length) {
    throw new Error("Uploaded file content is empty.");
  }

  const cloudinary = getCloudinary();
  const folder = getUploadFolder(firebaseUid, uploadType);
  const profileAssetPublicId = getProfileAssetPublicId(uploadType);

  const result = await new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "auto",
        public_id: profileAssetPublicId || undefined,
        use_filename: !profileAssetPublicId,
        unique_filename: !profileAssetPublicId,
        overwrite: Boolean(profileAssetPublicId),
      },
      (error, uploadResult) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(uploadResult);
      },
    );

    Readable.from([file.buffer]).pipe(uploadStream);
  });

  const mediaType = result.resource_type === "video" ? "video" : "image";

  return {
    mediaUrl:
      mediaType === "video"
        ? getPlayableVideoUrl(cloudinary, result.public_id)
        : result.secure_url,
    mediaType,
    publicId: result.public_id,
    format: result.format || "",
    width: Number(result.width) || 0,
    height: Number(result.height) || 0,
    duration: Number(result.duration) || 0,
    bytes: Number(result.bytes) || file.size || 0,
    thumbnailUrl:
      mediaType === "video"
        ? cloudinary.url(result.public_id, {
            resource_type: "video",
            secure: true,
            format: "jpg",
            start_offset: "0",
          })
        : result.secure_url,
  };
};
