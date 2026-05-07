import { Router } from "express";
import { getMyProfile, updateMyProfile } from "../controllers/profileController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";
 
const profileRouter = Router();
 
profileRouter.get("/me", requireFirebaseAuth, getMyProfile);
profileRouter.put("/me", requireFirebaseAuth, updateMyProfile);
 
export default profileRouter;