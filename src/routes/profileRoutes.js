import { Router } from "express";
import {
  getAllProfiles,
  getMyProfile,
  getProfileByIdParam,
  updateMyProfile,
} from "../controllers/profileController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const profileRouter = Router();

profileRouter.get("/", requireFirebaseAuth, getAllProfiles);
profileRouter.get("/me", requireFirebaseAuth, getMyProfile);
profileRouter.get("/:userId", requireFirebaseAuth, getProfileByIdParam);
profileRouter.put("/me", requireFirebaseAuth, updateMyProfile);

export default profileRouter;
