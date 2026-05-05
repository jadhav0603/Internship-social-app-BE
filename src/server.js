import app from "./app.js";
import { connectDatabase } from "./config/database.js";
import env from "./config/env.js";

const startServer = async () => {
  try {
    await connectDatabase();
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`Server running on port ${env.port}`);
  });
};

startServer();



