import cors from "cors";
import express from "express";
import authRouter from "./routes/authRoutes.js";
import chatRouter from "./routes/chatmessaging/chatRoutes.js";


const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "15mb" }));

app.use("/api/auth", authRouter);
app.use("/api/chat", chatRouter);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Social App Running...",
  });
});


export default app;
