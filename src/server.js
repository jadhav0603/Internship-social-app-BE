import app from "./app.js";
import { connectDatabase } from "./config/database.js";
import env from "./config/env.js";
import { initializeFirebaseAdmin, isFirebaseAdminConfigured } from "./config/firebaseAdmin.js";

const startServer = async () => {
  try {
    await connectDatabase();
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
  }

  if (isFirebaseAdminConfigured()) {
    initializeFirebaseAdmin();
    console.log("Firebase Admin ready");
  } else {
    console.warn("Firebase Admin is not configured. Auth sync endpoints will be unavailable.");
  }

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`Server running on port ${env.port}`);
  });
};

startServer();



