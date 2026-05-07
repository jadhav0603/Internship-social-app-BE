import { Router } from "express";
import authRouter from "./authRoutes.js";
import friendRouter from "./friendRoutes.js";

const router = Router();

router.use("/auth", authRouter);
router.use("/friends", friendRouter);

export default router;
