import { Router } from "express";
import authRouter from "./authRoutes.js";
import friendRouter from "./friendRoutes.js";
import notificationRouter from "./notificationRoutes.js";
import postRouter from "./postRoutes.js";
import searchRouter from "./searchRoutes.js";
import profileRouter from "./profileRoutes.js";
import userRouter from "./userRoutes.js";

const router = Router();

router.use("/auth", authRouter);
router.use("/friends", friendRouter);
router.use("/notifications", notificationRouter);
router.use("/profile", profileRouter);
router.use("/posts", postRouter);
router.use("/search", searchRouter);
router.use("/users", userRouter);

export default router;

