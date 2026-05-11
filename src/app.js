import cors from "cors";
import express from "express";
import env from "./config/env.js";
import apiRouter from "./routes/index.js";
import postRouter from "./routes/postRoutes.js";
import uploadRouter from "./routes/uploadRoutes.js";
import chatRouter from "./routes/chatmessaging/chatRoutes.js";
import settingsRouter from "./routes/settingsRoutes.js";
import commentRouter from "./routes/commentRoutes.js";
import reactionRouter from "./routes/reactionRoutes.js";
import reelsRouter from "./routes/reelsRoutes.js";

const app = express();

const corsOrigins = env.socketCorsOrigins
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowAnyOrigin = corsOrigins.length === 0 || corsOrigins.includes("*");
const corsOptions = {
  origin(origin, callback) {
    if (allowAnyOrigin || !origin || corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error("Origin not allowed by CORS."));
  },
  credentials: true,
};

app.use(
  cors(corsOptions),
);
app.use(express.json({ limit: "15mb" }));

app.use("/api/reels", reelsRouter);
app.use("/api", apiRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/posts", postRouter);
app.use("/api/chat", chatRouter);
app.use("/api/settings", settingsRouter);
app.use("/api", commentRouter);
app.use("/api", reactionRouter);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Social App Running...",
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

export default app;
