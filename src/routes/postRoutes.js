import { Router } from "express";
import {
  createAuthenticatedPost,
  getFeedPosts,
} from "../controllers/postsController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const postRouter = Router();

postRouter.post("/", requireFirebaseAuth, createAuthenticatedPost);
postRouter.get("/feed", requireFirebaseAuth, getFeedPosts);

export default postRouter;
