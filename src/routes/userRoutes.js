// @ts-check
// ─────────────────────────────────────────────
//  User Routes
// ─────────────────────────────────────────────
import { Router } from "express";
import { mentionSearchController } from "../controllers/userController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";
import { requireAppUser } from "../middlewares/chatmessaging/requireAppUser.js";

const userRouter = Router();

// GET /api/users/mention-search?q=swapnil&limit=8
userRouter.get("/mention-search", requireFirebaseAuth, requireAppUser, mentionSearchController);

export default userRouter;
