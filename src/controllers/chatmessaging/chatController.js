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
  markConversationAsRead,
  sendChatPushNotifications,
  sendMessage,
  startConversation,
} from "../../services/chatmessaging/chatService.js";
import {uploadChatImages} from "../../services/chatmessaging/chatMediaService.js";
import { getChatSocket, getOnlineSocketCount } from "../../socket/chatmessaging/chatSocket.js";
import { CHAT_SOCKET_EVENTS } from "../../socket/chatmessaging/socketEvents.js";
import Post from "../../models/postModel.js";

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
    message.includes("not a participant") ||
    message.includes("no longer message this account")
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
    const rawFiles = Array.isArray(req.files)
      ? req.files
      : req.files && typeof req.files === "object"
      ? Object.values(req.files).flat()
      : [];
    const attachments = await uploadChatImages(req.currentUser, rawFiles);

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

export const markConversationReadController = async (req, res) => {
  try {
    const result = await markConversationAsRead(
      req.currentUser,
      req.params.conversationId,
      req.body?.readAt || new Date(),
    );
    const io = getChatSocket();

    if (io && result.updated) {
      io.to(conversationRoom(req.params.conversationId)).emit(
        CHAT_SOCKET_EVENTS.MESSAGE_STATUS,
        {
          conversationId: req.params.conversationId,
          messageId: null,
          status: "seen",
          deliveredAt: null,
          seenAt: result.lastReadAt,
          userId: req.currentUser._id.toString(),
          clientMessageId: null,
        },
      );
      await emitConversationUpdate(
        req.params.conversationId,
        result.summary.participants.map((participant) => participant.id),
      );
    }

    return res.status(200).json({
      success: true,
      message: "Conversation marked as read.",
      data: {
        updated: result.updated,
        lastReadAt: result.lastReadAt,
        conversation: result.summary,
      },
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};

export const shareContentToChatsController = async (req, res) => {
  try {
    const { postId, contentType, recipientUserIds, sharedContent: rawSharedContent } = req.body;

    if (!Array.isArray(recipientUserIds) || recipientUserIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "recipientUserIds are required.",
      });
    }

    let post = null;
    let sharesCount = 0;
    let sharedContent = null;

    if (contentType === "profile") {
      const sharedProfileUserId =
        typeof rawSharedContent?.userId === "string" && rawSharedContent.userId.trim()
          ? rawSharedContent.userId.trim()
          : typeof rawSharedContent?.authorId === "string" && rawSharedContent.authorId.trim()
          ? rawSharedContent.authorId.trim()
          : "";

      if (!sharedProfileUserId) {
        return res.status(400).json({
          success: false,
          message: "shared profile userId is required.",
        });
      }

      sharedContent = {
        contentType: "profile",
        userId: sharedProfileUserId,
        username:
          typeof rawSharedContent?.username === "string"
            ? rawSharedContent.username.trim()
            : "",
        name:
          typeof rawSharedContent?.name === "string"
            ? rawSharedContent.name.trim()
            : "",
        profilePhoto:
          typeof rawSharedContent?.profilePhoto === "string"
            ? rawSharedContent.profilePhoto.trim()
            : "",
        bio:
          typeof rawSharedContent?.bio === "string"
            ? rawSharedContent.bio.slice(0, 200).trim()
            : "",
        authorId:
          typeof rawSharedContent?.authorId === "string"
            ? rawSharedContent.authorId.trim()
            : sharedProfileUserId,
        authorName:
          typeof rawSharedContent?.authorName === "string"
            ? rawSharedContent.authorName.trim()
            : "",
        authorAvatar:
          typeof rawSharedContent?.authorAvatar === "string"
            ? rawSharedContent.authorAvatar.trim()
            : "",
        thumbnailUrl:
          typeof rawSharedContent?.thumbnailUrl === "string"
            ? rawSharedContent.thumbnailUrl.trim()
            : "",
        caption:
          typeof rawSharedContent?.caption === "string"
            ? rawSharedContent.caption.slice(0, 200).trim()
            : "",
        postUrl: `/profile/${sharedProfileUserId}`,
        deepLink: `socialapp://profile/${sharedProfileUserId}`,
      };
    } else {
      if (!postId) {
        return res.status(400).json({
          success: false,
          message: "postId is required.",
        });
      }

      post = await Post.findById(postId).populate(
        "author",
        "displayName photoURL",
      );

      if (!post || post.isActive === false) {
        return res.status(404).json({
          success: false,
          message: "Content not found.",
        });
      }

      const resolvedContentType = contentType === "reel" ? "reel" : "post";
      const sharedPostId = post._id.toString();
      sharedContent = {
        contentType: resolvedContentType,
        postId: sharedPostId,
        thumbnailUrl: post.media?.thumbnailUrl || post.media?.secureUrl || post.mediaUrl || "",
        mediaUrl: post.media?.secureUrl || post.mediaUrl || "",
        caption: (post.caption || "").slice(0, 200),
        authorName: post.author?.displayName || "",
        authorAvatar: post.author?.photoURL || "",
        authorId: post.author?._id?.toString() || "",
        postUrl: `/posts/${sharedPostId}`,
        deepLink: `socialapp://post/${sharedPostId}`,
      };
    }

    const io = getChatSocket();
    const results = [];
    const capped = recipientUserIds.slice(0, 20);

    for (const recipientUserId of capped) {
      try {
        const conversationSummary = await startConversation(
          req.currentUser,
          recipientUserId,
        );

        const result = await sendMessage(
          req.currentUser,
          conversationSummary.id,
          {
            text: "",
            type: "shared_content",
            sharedContent,
          },
        );

        // Emit realtime events so both sender and receiver see it instantly
        if (io) {
          const realtimePayload = {
            conversationId: conversationSummary.id,
            message: result.message,
            session: result.session,
            meta: {},
          };
          const senderSummary = await getConversationSummaryForUser(
            req.currentUser,
            conversationSummary.id,
          );
          const participantIds = senderSummary.participants.map((participant) => participant.id);

          await Promise.all(
            participantIds.map(async (participantId) => {
              const isSender = participantId === req.currentUser._id.toString();
              const participantSummary = await getConversationSummaryForUser(
                { _id: participantId },
                conversationSummary.id,
              );
              io.to(`user:${participantId}`).emit(
                isSender
                  ? CHAT_SOCKET_EVENTS.MESSAGE_SENT
                  : CHAT_SOCKET_EVENTS.MESSAGE_NEW,
                {
                  ...realtimePayload,
                  conversation: participantSummary,
                },
              );
            }),
          );

          io.to(`conversation:${conversationSummary.id}`).emit(
            CHAT_SOCKET_EVENTS.MESSAGE_NEW,
            {
              ...realtimePayload,
              conversation: senderSummary,
            },
          );

          await emitConversationUpdate(conversationSummary.id, participantIds);
        }

        const offlineRecipientIds = [recipientUserId].filter(
          (userId) => getOnlineSocketCount(userId) === 0,
        );

        if (offlineRecipientIds.length > 0) {
          await sendChatPushNotifications(
            {
              _id: conversationSummary.id,
              participants: [req.currentUser._id.toString(), recipientUserId],
            },
            req.currentUser,
            result.message,
            { recipientIds: offlineRecipientIds },
          );
        }

        results.push({
          recipientUserId,
          conversationId: conversationSummary.id,
          messageId: result.message.id,
          success: true,
        });
      } catch (err) {
        results.push({
          recipientUserId,
          success: false,
          message: err.message,
        });
      }
    }

    if (post) {
      post.sharesCount = (post.sharesCount || 0) + 1;
      await post.save();
      sharesCount = post.sharesCount;
    }

    return res.status(201).json({
      success: true,
      data: {
        results,
        sharesCount,
      },
    });
  } catch (error) {
    return handleChatError(res, error);
  }
};
