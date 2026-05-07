import { Server } from "socket.io";
import { ensureDatabaseConnection, isDatabaseReady } from "../../config/database.js";
import User from "../../models/userModel.js";
import { verifyFirebaseToken } from "../../config/firebaseAdmin.js";
import {
  getConversationSummaryForUser,
  markConversationAsDelivered,
  markConversationAsRead,
  openConversation,
  sendMessage,
} from "../../services/chatmessaging/chatService.js";

const conversationRoom = (conversationId) => `conversation:${conversationId}`;
const userRoom = (userId) => `user:${userId}`;

let ioInstance = null;

const buildSocketUser = (user) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid,
  displayName: user.displayName,
  email: user.email,
  photoURL: user.photoURL,
});

const buildStatusPayload = ({
  conversationId,
  status,
  messageId = null,
  deliveredAt = null,
  seenAt = null,
  userId = null,
}) => ({
  conversationId,
  messageId,
  status,
  deliveredAt,
  seenAt,
  userId,
});

const getSocketToken = (socket) => {
  const authToken = socket.handshake.auth?.token;

  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const authorizationHeader = socket.handshake.headers?.authorization || "";
  if (authorizationHeader.startsWith("Bearer ")) {
    return authorizationHeader.slice(7).trim();
  }

  return "";
};

const emitConversationRefresh = async (conversationSummary, senderUser, payload, senderSocketId) => {
  const participantIds = conversationSummary.participants
    .map((participant) => participant.id)
    .filter((participantId) => participantId !== senderUser._id.toString());

  await Promise.all(
    participantIds.map(async (participantId) => {
      const participant = await User.findById(participantId);
      if (!participant) {
        return;
      }

      const summary = await getConversationSummaryForUser(participant, conversationSummary.id);
      ioInstance.to(userRoom(participantId)).emit("chat:message:new", {
        ...payload,
        conversation: summary,
      });
    }),
  );

  ioInstance.to(senderSocketId).emit("chat:message:sent", payload);
};

const emitConversationSummaryUpdate = async (conversationId, participantIds) => {
  await Promise.all(
    participantIds.map(async (participantId) => {
      const participant = await User.findById(participantId);

      if (!participant) {
        return;
      }

      const summary = await getConversationSummaryForUser(participant, conversationId);
      ioInstance.to(userRoom(participantId)).emit("chat:conversation:update", {
        conversationId,
        conversation: summary,
      });
    }),
  );
};

export const initializeChatSocket = (httpServer) => {
  if (ioInstance) {
    return ioInstance;
  }

  ioInstance = new Server(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      if (!isDatabaseReady()) {
        await ensureDatabaseConnection();
      }

      const token = getSocketToken(socket);

      if (!token) {
        next(new Error("Missing Firebase ID token."));
        return;
      }

      const decodedToken = await verifyFirebaseToken(token);
      const currentUser = await User.findOne({ firebaseUid: decodedToken.uid });

      if (!currentUser) {
        next(new Error("User profile not found in database. Please sync the user first."));
        return;
      }

      socket.data.authUser = decodedToken;
      socket.data.currentUser = currentUser;
      next();
    } catch (error) {
      next(error);
    }
  });

  ioInstance.on("connection", (socket) => {
    const currentUser = socket.data.currentUser;
    socket.join(userRoom(currentUser._id.toString()));

    socket.on("chat:join", async (payload = {}, ack) => {
      try {
        const result = await openConversation(currentUser, payload.conversationId, {
          messageLimit: payload.messageLimit,
        });
        socket.join(conversationRoom(payload.conversationId));
        ack?.({ success: true, data: result });

        if (result.readState?.updated) {
          socket.to(conversationRoom(payload.conversationId)).emit(
            "chat:message:status",
            buildStatusPayload({
              conversationId: payload.conversationId,
              status: "seen",
              seenAt: result.readState.lastReadAt,
              userId: currentUser._id.toString(),
            }),
          );
          await emitConversationSummaryUpdate(
            payload.conversationId,
            result.conversation.participants.map((participant) => participant.id),
          );
        }
      } catch (error) {
        ack?.({ success: false, message: error.message || "Failed to join conversation." });
      }
    });

    socket.on("chat:leave", (payload = {}) => {
      if (payload.conversationId) {
        socket.leave(conversationRoom(payload.conversationId));
      }
    });

    socket.on("chat:typing", async (payload = {}) => {
      if (!payload.conversationId) {
        return;
      }

      socket.to(conversationRoom(payload.conversationId)).emit("chat:typing", {
        conversationId: payload.conversationId,
        isTyping: Boolean(payload.isTyping),
        user: buildSocketUser(currentUser),
      });
    });

    socket.on("chat:read", async (payload = {}, ack) => {
      try {
        if (!payload.conversationId) {
          throw new Error("Conversation id is required.");
        }

        const result = await markConversationAsRead(
          currentUser,
          payload.conversationId,
          payload.readAt || new Date(),
        );

        if (result.updated) {
          socket.to(conversationRoom(payload.conversationId)).emit(
            "chat:message:status",
            buildStatusPayload({
              conversationId: payload.conversationId,
              status: "seen",
              seenAt: result.lastReadAt,
              userId: currentUser._id.toString(),
            }),
          );
          await emitConversationSummaryUpdate(
            payload.conversationId,
            result.summary.participants.map((participant) => participant.id),
          );
        }

        ack?.({
          success: true,
          data: {
            conversation: result.summary,
            updated: result.updated,
            lastReadAt: result.lastReadAt,
          },
        });
      } catch (error) {
        ack?.({ success: false, message: error.message || "Failed to update read state." });
      }
    });

    socket.on("chat:message:send", async (payload = {}, ack) => {
      try {
        const result = await sendMessage(currentUser, payload.conversationId, payload);
        const senderId = currentUser._id.toString();
        let conversationSummary = await getConversationSummaryForUser(
          currentUser,
          payload.conversationId,
        );
        const recipientIds = conversationSummary.participants
          .map((participant) => participant.id)
          .filter((participantId) => participantId !== senderId);

        for (const recipientId of recipientIds) {
          const roomSize = ioInstance.sockets.adapter.rooms.get(userRoom(recipientId))?.size || 0;

          if (!roomSize) {
            continue;
          }

          const recipientUser = await User.findById(recipientId);

          if (!recipientUser) {
            continue;
          }

          await markConversationAsDelivered(recipientUser, payload.conversationId, result.message.createdAt);
        }

        conversationSummary = await getConversationSummaryForUser(
          currentUser,
          payload.conversationId,
        );
        const realtimePayload = {
          conversationId: payload.conversationId,
          conversation: conversationSummary,
          session: result.session,
          message: result.message,
        };

        await emitConversationRefresh(conversationSummary, currentUser, realtimePayload, socket.id);
        if (recipientIds.length > 0) {
          ioInstance.to(socket.id).emit(
            "chat:message:status",
            buildStatusPayload({
              conversationId: payload.conversationId,
              messageId: result.message.id,
              status:
                realtimePayload.message.seenAt ||
                conversationSummary.otherParticipantLastReadAt
                  ? "seen"
                  : conversationSummary.otherParticipantLastDeliveredAt
                  ? "received"
                  : "sent",
              deliveredAt: conversationSummary.otherParticipantLastDeliveredAt || null,
              seenAt: conversationSummary.otherParticipantLastReadAt || null,
              userId: recipientIds[0],
            }),
          );
          await emitConversationSummaryUpdate(payload.conversationId, [
            senderId,
            ...recipientIds,
          ]);
        }
        ioInstance.to(conversationRoom(payload.conversationId)).emit("chat:typing", {
          conversationId: payload.conversationId,
          isTyping: false,
          user: buildSocketUser(currentUser),
        });

        ack?.({ success: true, data: realtimePayload });
      } catch (error) {
        ack?.({ success: false, message: error.message || "Failed to send realtime message." });
      }
    });
  });

  return ioInstance;
};

export const getChatSocket = () => ioInstance;
