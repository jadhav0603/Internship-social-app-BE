import multer from "multer";

const FIVE_MB = 5 * 1024 * 1024;

const storage = multer.memoryStorage();

const imageFileFilter = (_req, file, callback) => {
  if (typeof file.mimetype === "string" && file.mimetype.startsWith("image/")) {
    callback(null, true);
    return;
  }

  callback(new Error("Only image uploads are supported right now."));
};

export const chatMediaUpload = multer({
  storage,
  limits: {
    fileSize: FIVE_MB,
    files: 6,
  },
  fileFilter: imageFileFilter,
});
