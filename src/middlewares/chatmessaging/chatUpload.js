import multer from "multer";

const TWENTY_FIVE_MB = 25 * 1024 * 1024;

const storage = multer.memoryStorage();

const supportedMimePrefixes = ["image/", "video/", "audio/", "application/"];

const chatFileFilter = (_req, file, callback) => {
  if (
    typeof file.mimetype === "string" &&
    supportedMimePrefixes.some((prefix) => file.mimetype.startsWith(prefix))
  ) {
    callback(null, true);
    return;
  }

  callback(new Error("Only image, video, audio, or document uploads are supported."));
};

export const chatMediaUpload = multer({
  storage,
  limits: {
    fileSize: TWENTY_FIVE_MB,
    files: 6,
  },
  fileFilter: chatFileFilter,
});
