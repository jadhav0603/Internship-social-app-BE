import { Router } from "express";
import {
  getMyProfile,
  getUserProfile,
  updateMyProfile,
} from "../controllers/profileController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const profileRouter = Router();

profileRouter.get("/me", requireFirebaseAuth, getMyProfile);
profileRouter.get("/users/:identifier", requireFirebaseAuth, getUserProfile);
profileRouter.put("/me", requireFirebaseAuth, updateMyProfile);

export default profileRouter;
