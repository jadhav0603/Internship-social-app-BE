import { Router } from "express";
import {
  getAuthenticatedUser,
  resendForgotPasswordOtp,
  resendSignupVerificationOtp,
  startForgotPassword,
  startSignup,
  syncAuthenticatedUser,
  updateAuthenticatedUserFcmToken,
  verifyForgotPassword,
  verifySignup,
} from "../controllers/authController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const authRouter = Router();

authRouter.post("/signup/start", startSignup);
authRouter.post("/signup/verify", verifySignup);
authRouter.post("/signup/resend-otp", resendSignupVerificationOtp);
authRouter.post("/forgot-password/start", startForgotPassword);
authRouter.post("/forgot-password/verify", verifyForgotPassword);
authRouter.post("/forgot-password/resend-otp", resendForgotPasswordOtp);
authRouter.post("/sync", requireFirebaseAuth, syncAuthenticatedUser);
authRouter.put("/device-token", requireFirebaseAuth, updateAuthenticatedUserFcmToken);
authRouter.get("/me", requireFirebaseAuth, getAuthenticatedUser);

export default authRouter;
