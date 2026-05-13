import app from "./app.js";
import { createServer } from "node:http";
import { connectDatabase } from "./config/database.js";
import env from "./config/env.js";
import { initializeFirebaseAdmin, isFirebaseAdminConfigured } from "./config/firebaseAdmin.js";
import { initializeChatSocket } from "./socket/chatmessaging/chatSocket.js";
import { initializeCommentSocket } from "./socket/commentSocket.js";
import { ensureLikeIndexes } from "./models/reactionModel.js";

const startServer = async () => {
  try {
    await connectDatabase();
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }

  if (isFirebaseAdminConfigured()) {
    initializeFirebaseAdmin();
    console.log("Firebase Admin ready");
  } else {
    console.warn("Firebase Admin is not configured. Auth sync endpoints will be unavailable.");
  }

  const httpServer = createServer(app);
  initializeChatSocket(httpServer);
  initializeCommentSocket();

  httpServer.listen(env.port, env.socketHost, () => {
    console.log(`Server running on ${env.socketHost}:${env.port}`);
    
    // Run background tasks without blocking server startup
    ensureLikeIndexes().catch(err => console.error("Index sync failed:", err));
  });
};

startServer();



