import { Router } from "express";
import authRouter from "./authRoutes.js";
import friendRouter from "./friendRoutes.js";
import profileRouter from "./profileRoutes.js";

const router = Router();

router.use("/auth", authRouter);
router.use("/friends", friendRouter);
router.use("/profile", profileRouter);

export default router;
