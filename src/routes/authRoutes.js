import { Router } from "express";
import {
  getAuthenticatedUser,
  syncAuthenticatedUser,
  updateAuthenticatedUserFcmToken,
} from "../controllers/authController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const authRouter = Router();

authRouter.post("/sync", requireFirebaseAuth, syncAuthenticatedUser);
authRouter.put("/device-token", requireFirebaseAuth, updateAuthenticatedUserFcmToken);
authRouter.get("/me", requireFirebaseAuth, getAuthenticatedUser);

export default authRouter;
