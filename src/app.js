import cors from "cors";
import express from "express";
import apiRouter from "./routes/index.js";
import postRouter from "./routes/postRoutes.js";
import uploadRouter from "./routes/uploadRoutes.js";
import chatRouter from "./routes/chatmessaging/chatRoutes.js";
import commentRouter from "./routes/commentRoutes.js";
import reactionRouter from "./routes/reactionRoutes.js";

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "15mb" }));

app.use("/api", apiRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/posts", postRouter);
app.use("/api/chat", chatRouter);
app.use("/api", commentRouter);
app.use("/api", reactionRouter);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Social App Running...",
  });
});

export default app;
