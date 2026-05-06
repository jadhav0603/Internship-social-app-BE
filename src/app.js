import cors from "cors";
import express from "express";
import apiRouter from "./routes/index.js";

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "15mb" }));

app.use("/api", apiRouter);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Social App Running...",
  });
});

export default app;
