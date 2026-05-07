import {
  clearConversationForSelf,
  createSession,
  deleteMessageForEveryone,
  deleteMessageForSelf,
  deleteSessionForSelf,
  editMessage,
  listChatUsers,
  listConversations,
  muteConversationForSelf,
  openConversation,
  pinConversationForSelf,
  sendMessage,
  startConversation,
} from "../../services/chatmessaging/chatService.js";
import {uploadChatImages} from "../../services/chatmessaging/chatMediaService.js";

const handleChatError = (res, error) => {
  const message = error.message || "Chat operation failed.";
  let statusCode = 500;

  if (
    message.startsWith("Invalid ") ||
    message.includes("required") ||
    message.includes("cannot") ||
    message.includes("Only image uploads")
  ) {
    statusCode = 400;
  } else if (message.includes("not found")) {
    statusCode = 404;
  } else if (
    message.includes("Only the sender") ||
    message.includes("not a participant")
  ) {
    statusCode = 403;
  }

  return res.status(statusCode).json({
    success: false,
    message,
  });
};

export const startConversationController = async (req, res) => {
  try {
    const conversation = await startConversation(
      req.currentUser,
      req.body?.participantUserId,
    );

    return res.status(200).json({
      success: true,
      message: "Conversation ready.",
      data: conversation,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const listConversationsController = async (req, res) => {
  try {
    const result = await listConversations(req.currentUser, req.query);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const listChatUsersController = async (req, res) => {
  try {
    const users = await listChatUsers(req.currentUser, req.query);

    return res.status(200).json({
      success: true,
      data: users,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const openConversationController = async (req, res) => {
  try {
    const result = await openConversation(
      req.currentUser,
      req.params.conversationId,
      req.query,
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const createSessionController = async (req, res) => {
  try {
    const session = await createSession(
      req.currentUser,
      req.params.conversationId,
      req.body,
    );

    return res.status(201).json({
      success: true,
      message: "Session created successfully.",
      data: session,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const sendMessageController = async (req, res) => {
  try {
    const result = await sendMessage(
      req.currentUser,
      req.params.conversationId,
      req.body,
    );

    return res.status(201).json({
      success: true,
      message: "Message sent successfully.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const uploadChatMediaController = async (req, res) => {
  try {
    const attachments = await uploadChatImages(req.currentUser, req.files || []);

    return res.status(201).json({
      success: true,
      message: "Media uploaded successfully.",
      data: {
        attachments,
      },
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const editMessageController = async (req, res) => {
  try {
    const message = await editMessage(req.currentUser, req.params.messageId, req.body);

    return res.status(200).json({
      success: true,
      message: "Message updated successfully.",
      data: message,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const deleteMessageForSelfController = async (req, res) => {
  try {
    const result = await deleteMessageForSelf(req.currentUser, req.params.messageId);

    return res.status(200).json({
      success: true,
      message: "Message hidden for current user.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const deleteMessageForEveryoneController = async (req, res) => {
  try {
    const result = await deleteMessageForEveryone(
      req.currentUser,
      req.params.messageId,
    );

    return res.status(200).json({
      success: true,
      message: "Message deleted for everyone.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const deleteSessionController = async (req, res) => {
  try {
    const result = await deleteSessionForSelf(req.currentUser, req.params.sessionId);

    return res.status(200).json({
      success: true,
      message: "Session hidden for current user.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const clearConversationController = async (req, res) => {
  try {
    const result = await clearConversationForSelf(
      req.currentUser,
      req.params.conversationId,
    );

    return res.status(200).json({
      success: true,
      message: "Conversation cleared for current user.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const pinConversationController = async (req, res) => {
  try {
    const result = await pinConversationForSelf(req.currentUser, req.params.conversationId);
    return res.status(200).json({
      success: true,
      message: "Conversation pin toggled.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const muteConversationController = async (req, res) => {
  try {
    const result = await muteConversationForSelf(
      req.currentUser,
      req.params.conversationId,
      req.body.type,
    );
    return res.status(200).json({
      success: true,
      message: "Conversation mute toggled.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};
