import { Router } from "express";
import {
  createAuthenticatedPost,
  getAuthenticatedPosts,
  getFilteredPosts,
  getFeedPosts,
  toggleSavePostController,
} from "../controllers/postsController.js";

import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const postRouter = Router();

postRouter.get(
  "/",
  requireFirebaseAuth,
  getFilteredPosts,
);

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

postRouter.post(
  "/:postId/save",
  requireFirebaseAuth,
  toggleSavePostController,
);

export default postRouter;
