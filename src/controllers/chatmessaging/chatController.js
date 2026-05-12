import {
  clearConversationForSelf,
  createSession,
  deleteConversationForSelf,
  deleteMessages,
  deleteMessageForEveryone,
  deleteMessageForSelf,
  deleteSessionForSelf,
  editMessage,
  getConversationSummaryForUser,
  listChatUsers,
  listConversations,
  muteConversationForSelf,
  openConversation,
  pinConversationForSelf,
  sendChatPushNotifications,
  sendMessage,
  startConversation,
} from "../../services/chatmessaging/chatService.js";
import {uploadChatImages} from "../../services/chatmessaging/chatMediaService.js";
import { getChatSocket, getOnlineSocketCount } from "../../socket/chatmessaging/chatSocket.js";
import { CHAT_SOCKET_EVENTS } from "../../socket/chatmessaging/socketEvents.js";

const handleChatError = (res, error) => {
  const message = error.message || "Chat operation failed.";
  let statusCode = 500;

  if (
    message.startsWith("Invalid ") ||
    message.includes("required") ||
    message.includes("cannot") ||
    message.includes("Only image uploads") ||
    message.includes("supported")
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

const conversationRoom = (conversationId) => `conversation:${conversationId}`;
const userRoom = (userId) => `user:${userId}`;

const emitConversationUpdate = async (conversationId, participantIds) => {
  const io = getChatSocket();

  if (!io) {
    return;
  }

  await Promise.all(
    participantIds.map(async (participantId) => {
      const participant = { _id: participantId };
      const summary = await getConversationSummaryForUser(participant, conversationId);
      io.to(userRoom(String(participantId))).emit(CHAT_SOCKET_EVENTS.CONVERSATION_UPDATE, {
        conversationId,
        conversation: summary,
      });
    }),
  );
};

const emitMessageMutation = (conversationId, payload, participantIds, scope = "everyone") => {
  const io = getChatSocket();

  if (!io) {
    return;
  }

  if (scope === "self") {
    io.to(userRoom(String(payload.actorUserId))).emit(CHAT_SOCKET_EVENTS.MESSAGE_UPDATE, payload);
    return;
  }

  io.to(conversationRoom(conversationId)).emit(CHAT_SOCKET_EVENTS.MESSAGE_UPDATE, payload);
  participantIds.forEach((participantId) => {
    io.to(userRoom(String(participantId))).emit(CHAT_SOCKET_EVENTS.MESSAGE_UPDATE, payload);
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
    const conversation = await getConversationSummaryForUser(
      req.currentUser,
      result.message.conversationId,
    );
    const participantIds = conversation.participants.map((participant) => participant.id);
    const recipientIds = participantIds.filter(
      (participantId) => participantId !== req.currentUser._id.toString(),
    );
    const io = getChatSocket();

    if (io) {
      const emittedAt = new Date().toISOString();

      await Promise.all(
        recipientIds.map(async (recipientId) => {
          const recipientSummary = await getConversationSummaryForUser(
            { _id: recipientId },
            result.message.conversationId,
          );

          io.to(userRoom(recipientId)).emit(CHAT_SOCKET_EVENTS.MESSAGE_NEW, {
            conversationId: result.message.conversationId,
            conversation: recipientSummary,
            session: result.session,
            message: result.message,
            meta: {
              clientMessageId: null,
              sourceSocketId: null,
              emittedAt,
            },
          });
        }),
      );

      await emitConversationUpdate(conversation.id, participantIds);
    }

    const offlineRecipientIds = recipientIds.filter(
      (recipientId) => getOnlineSocketCount(recipientId) === 0,
    );

    if (offlineRecipientIds.length > 0) {
      await sendChatPushNotifications(
        {
          _id: result.message.conversationId,
          participants: participantIds,
        },
        req.currentUser,
        result.message,
        { recipientIds: offlineRecipientIds },
      );
    }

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
    const conversation = await getConversationSummaryForUser(
      req.currentUser,
      message.conversationId,
    );
    const participantIds = conversation.participants.map((participant) => participant.id);
    emitMessageMutation(
      message.conversationId,
      {
        conversationId: message.conversationId,
        action: "edit",
        message,
        messageIds: [message.id],
        actorUserId: req.currentUser._id.toString(),
      },
      participantIds,
    );
    await emitConversationUpdate(conversation.id, participantIds);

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
    emitMessageMutation(
      result.conversationId,
      {
        conversationId: result.conversationId,
        action: "delete:self",
        messageIds: [result.messageId],
        actorUserId: req.currentUser._id.toString(),
      },
      [],
      "self",
    );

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
    const conversation = await getConversationSummaryForUser(
      req.currentUser,
      result.conversationId,
    );
    const participantIds = conversation.participants.map((participant) => participant.id);
    emitMessageMutation(
      conversation.id,
      {
        conversationId: conversation.id,
        action: "delete:everyone",
        messageIds: [result.messageId],
        actorUserId: req.currentUser._id.toString(),
      },
      participantIds,
    );
    await emitConversationUpdate(conversation.id, participantIds);

    return res.status(200).json({
      success: true,
      message: "Message deleted for everyone.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const deleteMessagesController = async (req, res) => {
  try {
    const result = await deleteMessages(req.currentUser, req.params.conversationId, req.body);
    const conversation = await getConversationSummaryForUser(
      req.currentUser,
      req.params.conversationId,
    );
    const participantIds = conversation.participants.map((participant) => participant.id);

    emitMessageMutation(
      conversation.id,
      {
        conversationId: conversation.id,
        action: result.scope === "everyone" ? "delete:everyone" : "delete:self",
        messageIds: result.messageIds,
        messages: result.messages,
        actorUserId: req.currentUser._id.toString(),
      },
      participantIds,
      result.scope,
    );
    await emitConversationUpdate(conversation.id, participantIds);

    return res.status(200).json({
      success: true,
      message:
        result.scope === "everyone"
          ? "Messages deleted for everyone."
          : "Messages hidden for current user.",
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

export const deleteConversationController = async (req, res) => {
  try {
    const result = await deleteConversationForSelf(
      req.currentUser,
      req.params.conversationId,
    );

    return res.status(200).json({
      success: true,
      message: "Conversation deleted for current user.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const pinConversationController = async (req, res) => {
  try {
    const result = await pinConversationForSelf(req.currentUser, req.params.conversationId);
    const io = getChatSocket();

    if (io) {
      const summary = await getConversationSummaryForUser(
        req.currentUser,
        req.params.conversationId,
      );
      io.to(userRoom(req.currentUser._id.toString())).emit(
        CHAT_SOCKET_EVENTS.CONVERSATION_UPDATE,
        {
          conversationId: req.params.conversationId,
          conversation: summary,
        },
      );
    }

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
    const io = getChatSocket();

    if (io) {
      const summary = await getConversationSummaryForUser(
        req.currentUser,
        req.params.conversationId,
      );
      io.to(userRoom(req.currentUser._id.toString())).emit(
        CHAT_SOCKET_EVENTS.CONVERSATION_UPDATE,
        {
          conversationId: req.params.conversationId,
          conversation: summary,
        },
      );
    }

    return res.status(200).json({
      success: true,
      message: "Conversation mute toggled.",
      data: result,
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};
