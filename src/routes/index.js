import { Router } from "express";
import authRouter from "./authRoutes.js";
import friendRouter from "./friendRoutes.js";
import searchRouter from "./searchRoutes.js";

const router = Router();

router.use("/auth", authRouter);
router.use("/friends", friendRouter);
router.use("/search", searchRouter);

export default router;
