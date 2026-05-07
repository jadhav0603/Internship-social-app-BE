import multer from "multer";

const TEN_MB = 10 * 1024 * 1024;
const FIFTY_MB = 50 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/mov",
  "video/quicktime",
]);

const storage = multer.memoryStorage();

const fileFilter = (_req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    cb(
      new Error(
        "Unsupported file type. Allowed types: image/jpeg, image/png, image/webp, video/mp4, video/mov.",
      ),
    );
    return;
  }

  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: FIFTY_MB,
    files: 1,
  },
});

export const uploadSingleMedia = upload.single("file");

export const validateUploadedMedia = (req, res, next) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      message: "A single media file is required.",
    });
  }

  const isVideo = req.file.mimetype.startsWith("video/");
  const maxAllowedSize = isVideo ? FIFTY_MB : TEN_MB;

  if (req.file.size > maxAllowedSize) {
    const maxSizeLabel = isVideo ? "50MB" : "10MB";
    return res.status(400).json({
      success: false,
      message: `Selected ${isVideo ? "video" : "image"} exceeds the ${maxSizeLabel} limit.`,
    });
  }

  req.mediaUpload = {
    mediaType: isVideo ? "video" : "image",
  };

  return next();
};

export const handleUploadMiddlewareError = (error, _req, res, next) => {
  if (!error) {
    return next();
  }

  if (error instanceof multer.MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Selected file exceeds the 50MB upload limit."
        : error.message;

    return res.status(400).json({
      success: false,
      message,
    });
  }

  return res.status(400).json({
    success: false,
    message: error.message || "Unable to process uploaded media.",
  });
};
