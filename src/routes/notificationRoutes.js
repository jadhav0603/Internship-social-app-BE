import { Router } from "express";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../controllers/notificationController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const notificationRouter = Router();

notificationRouter.use(requireFirebaseAuth);

// NOTE: /unread-count and /read-all must be declared BEFORE /:notificationId/read
// to prevent Express from treating "unread-count" as a param
notificationRouter.get("/unread-count", getUnreadCount);
notificationRouter.patch("/read-all", markAllNotificationsRead);
notificationRouter.get("/", listNotifications);
notificationRouter.patch("/:notificationId/read", markNotificationRead);

export default notificationRouter;
