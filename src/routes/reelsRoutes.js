import { Router } from "express";
import {
  getReelsFeed,
  uploadReel,
  likeReel,
  commentOnReel,
  shareReel,
  followUserFromReel,
} from "../controllers/reelsController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const reelsRouter = Router();

reelsRouter.get("/feed", requireFirebaseAuth, getReelsFeed);
reelsRouter.post("/upload", requireFirebaseAuth, uploadReel);
reelsRouter.post("/follow", requireFirebaseAuth, followUserFromReel);
reelsRouter.post("/:id/like", requireFirebaseAuth, likeReel);
reelsRouter.post("/:id/comment", requireFirebaseAuth, commentOnReel);
reelsRouter.post("/:id/share", requireFirebaseAuth, shareReel);

export default reelsRouter;
