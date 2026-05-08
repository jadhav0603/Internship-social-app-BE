import { Router } from "express";
import {
  createAuthenticatedPost,
  getAuthenticatedPosts,
  getFeedPosts,
} from "../controllers/postsController.js";

import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const postRouter = Router();

postRouter.get(
  "/me",
  requireFirebaseAuth,
  getAuthenticatedPosts,
);

postRouter.post(
  "/",
  requireFirebaseAuth,
  createAuthenticatedPost,
);

postRouter.get(
  "/feed",
  requireFirebaseAuth,
  getFeedPosts,
);

export default postRouter;