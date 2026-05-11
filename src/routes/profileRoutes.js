import { Router } from "express";
import {
  getMyProfile,
  getProfileByIdForViewer,
  updateMyProfile,
} from "../controllers/profileController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const profileRouter = Router();

profileRouter.get("/me", requireFirebaseAuth, getMyProfile);
profileRouter.put("/me", requireFirebaseAuth, updateMyProfile);
profileRouter.get("/:userId", requireFirebaseAuth, getProfileByIdForViewer);

export default profileRouter;
