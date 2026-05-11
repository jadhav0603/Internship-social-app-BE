import { Router } from "express";
import {
  getMyProfile,
  getProfileByIdForViewer,
  getUserProfile,
  getProfileByIdParam,
  updateMyProfile,
} from "../controllers/profileController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const profileRouter = Router();

profileRouter.get("/me", requireFirebaseAuth, getMyProfile);
profileRouter.get("/users/:identifier", requireFirebaseAuth, getUserProfile);
profileRouter.get("/:userId", requireFirebaseAuth, getProfileByIdParam);
profileRouter.put("/me", requireFirebaseAuth, updateMyProfile);
profileRouter.get("/:userId", requireFirebaseAuth, getProfileByIdForViewer);

export default profileRouter;
