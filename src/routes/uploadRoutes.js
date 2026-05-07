import { Router } from "express";
import { uploadMedia } from "../controllers/uploadsController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";
import {
  handleUploadMiddlewareError,
  uploadSingleMedia,
  validateUploadedMedia,
} from "../middlewares/uploadMiddleware.js";

const uploadRouter = Router();

uploadRouter.post(
  "/",
  requireFirebaseAuth,
  uploadSingleMedia,
  handleUploadMiddlewareError,
  validateUploadedMedia,
  uploadMedia,
);

export default uploadRouter;
