import { Router } from "express";
import { createAuthenticatedPost } from "../controllers/postsController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const postRouter = Router();

postRouter.post("/", requireFirebaseAuth, createAuthenticatedPost);

export default postRouter;
