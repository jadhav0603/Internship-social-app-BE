import {Router} from "express";
import {
  clearConversationController,
  createSessionController,
  deleteConversationController,
  deleteMessageForEveryoneController,
  deleteMessagesController,
  deleteMessageForSelfController,
  deleteSessionController,
  editMessageController,
  listChatUsersController,
  listConversationsController,
  markConversationReadController,
  muteConversationController,
  openConversationController,
  pinConversationController,
  sendMessageController,
  shareContentToChatsController,
  startConversationController,
  uploadChatMediaController,
} from "../../controllers/chatmessaging/chatController.js";
import {requireFirebaseAuth} from "../../middlewares/authMiddleware.js";
import {chatMediaUpload} from "../../middlewares/chatmessaging/chatUpload.js";
import {requireAppUser} from "../../middlewares/chatmessaging/requireAppUser.js";

const chatRouter = Router();

chatRouter.use(requireFirebaseAuth, requireAppUser);

chatRouter.post("/conversations", startConversationController);
chatRouter.get("/conversations", listConversationsController);
chatRouter.get("/users", listChatUsersController);
chatRouter.get("/conversations/:conversationId", openConversationController);
chatRouter.patch("/conversations/:conversationId/read", markConversationReadController);
chatRouter.post("/conversations/:conversationId/sessions", createSessionController);
chatRouter.post("/conversations/:conversationId/messages", sendMessageController);
chatRouter.post(
  "/media",
  chatMediaUpload.any(),
  uploadChatMediaController,
);
chatRouter.post("/conversations/:conversationId/pin", pinConversationController);
chatRouter.post("/conversations/:conversationId/mute", muteConversationController);
chatRouter.delete("/conversations/:conversationId/clear", clearConversationController);
chatRouter.delete("/conversations/:conversationId/delete", deleteConversationController);
chatRouter.put("/messages/:messageId", editMessageController);
chatRouter.delete("/messages/:messageId", deleteMessageForSelfController);
chatRouter.delete("/messages/:messageId/everyone", deleteMessageForEveryoneController);
chatRouter.post("/conversations/:conversationId/messages/delete", deleteMessagesController);
chatRouter.delete("/sessions/:sessionId", deleteSessionController);
chatRouter.post("/share-content", shareContentToChatsController);

export default chatRouter;
