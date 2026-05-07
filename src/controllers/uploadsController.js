import { uploadMediaFile } from "../services/uploadService.js";

const getAuthenticatedUid = (req) => req.user?.uid || req.authUser?.uid || "";

export const uploadMedia = async (req, res) => {
  try {
    const firebaseUid = getAuthenticatedUid(req);
    const data = await uploadMediaFile({
      file: req.file,
      firebaseUid,
      uploadType: req.body?.uploadType,
    });

    return res.status(200).json({
      mediaUrl: data.mediaUrl,
      mediaType: data.mediaType,
      publicId: data.publicId,
      format: data.format,
      width: data.width,
      height: data.height,
      duration: data.duration,
      bytes: data.bytes,
      thumbnailUrl: data.thumbnailUrl,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to upload media.",
    });
  }
};
