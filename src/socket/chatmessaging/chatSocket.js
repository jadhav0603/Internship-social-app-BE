import { Server } from "socket.io";
import env from "../../config/env.js";
import { ensureDatabaseConnection, isDatabaseReady } from "../../config/database.js";
import User from "../../models/userModel.js";
import { verifyFirebaseToken } from "../../config/firebaseAdmin.js";
import { extractFirebaseToken } from "../../utils/authToken.js";
import {
  getConversationSummaryForUser,
  markConversationAsDelivered,
  markConversationAsRead,
  openConversation,
  sendChatPushNotifications,
  sendMessage,
} from "../../services/chatmessaging/chatService.js";
import { CHAT_SOCKET_EVENTS } from "./socketEvents.js";

const conversationRoom = (conversationId) => `conversation:${conversationId}`;
const userRoom = (userId) => `user:${userId}`;

let ioInstance = null;
const onlineUsers = new Map();

const socketLog = (_event, _details = {}) => {};

const getCorsOriginMatcher = () => {
  const origins = env.socketCorsOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0 || origins.includes("*")) {
    return (_origin, callback) => callback(null, true);
  }

  return (origin, callback) => {
    if (!origin || origins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error("Origin not allowed by Socket.IO CORS."));
  };
};

const getRoomSize = (roomName) => ioInstance?.sockets.adapter.rooms.get(roomName)?.size || 0;

const getSocketRooms = (socket) =>
  Array.from(socket.rooms || []).filter((room) => room !== socket.id);

const joinTrackedRoom = (socket, roomName, reason) => {
  const alreadyJoined = socket.rooms.has(roomName);
  socket.join(roomName);

  socketLog("room:join", {
    socketId: socket.id,
    userId: socket.data.currentUser?._id?.toString(),
    room: roomName,
    reason,
    alreadyJoined,
    roomSize: getRoomSize(roomName),
    joinedRooms: getSocketRooms(socket),
  });

  return !alreadyJoined;
};

const leaveTrackedRoom = (socket, roomName, reason) => {
  const joined = socket.rooms.has(roomName);

  if (!joined) {
    socketLog("room:leave:skip", {
      socketId: socket.id,
      userId: socket.data.currentUser?._id?.toString(),
      room: roomName,
      reason,
    });
    return false;
  }

  socket.leave(roomName);
  socketLog("room:leave", {
    socketId: socket.id,
    userId: socket.data.currentUser?._id?.toString(),
    room: roomName,
    reason,
    roomSize: getRoomSize(roomName),
    joinedRooms: getSocketRooms(socket),
  });
  return true;
};

const trackOnlineUser = (userId, socketId) => {
  const next = onlineUsers.get(userId) || new Set();
  next.add(socketId);
  onlineUsers.set(userId, next);
  return next.size;
};

const untrackOnlineUser = (userId, socketId) => {
  const existing = onlineUsers.get(userId);

  if (!existing) {
    return 0;
  }

  existing.delete(socketId);

  if (existing.size === 0) {
    onlineUsers.delete(userId);
    return 0;
  }

  return existing.size;
};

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
  clientMessageId = null,
}) => ({
  conversationId,
  messageId,
  status,
  deliveredAt,
  seenAt,
  userId,
  clientMessageId,
});

const getSocketToken = (socket) => {
  const authToken = socket.handshake.auth?.token;

  if (typeof authToken === "string" && authToken.trim()) {
    return extractFirebaseToken(authToken);
  }

  return extractFirebaseToken(socket.handshake.headers?.authorization || "");
};

const emitConversationRefresh = async (
  conversationSummary,
  senderUser,
  payload,
  senderSocketId,
) => {
  const participantIds = conversationSummary.participants
    .map((participant) => participant.id)
    .filter((participantId) => participantId !== senderUser._id.toString());
  const activeConversationRoom = conversationRoom(conversationSummary.id);

  socketLog("emit:start", {
    event: CHAT_SOCKET_EVENTS.MESSAGE_NEW,
    socketId: senderSocketId,
    senderUserId: senderUser._id.toString(),
    conversationId: conversationSummary.id,
    recipientIds: participantIds,
    conversationRoomSize: getRoomSize(activeConversationRoom),
  });

  await Promise.all(
    participantIds.map(async (participantId) => {
      const participant = await User.findById(participantId);
      if (!participant) {
        return;
      }

      const summary = await getConversationSummaryForUser(participant, conversationSummary.id);
      const recipientRoom = userRoom(participantId);
      ioInstance.to(recipientRoom).emit(CHAT_SOCKET_EVENTS.MESSAGE_NEW, {
        ...payload,
        conversation: summary,
      });

      socketLog("emit:recipient", {
        event: CHAT_SOCKET_EVENTS.MESSAGE_NEW,
        socketId: senderSocketId,
        recipientUserId: participantId,
        recipientOnline: getRoomSize(recipientRoom) > 0,
        recipientRoom,
        recipientRoomSize: getRoomSize(recipientRoom),
        conversationId: conversationSummary.id,
      });
    }),
  );

  ioInstance.except(senderSocketId).to(userRoom(senderUser._id.toString())).emit(
    CHAT_SOCKET_EVENTS.MESSAGE_NEW,
    payload,
  );
  ioInstance.except(senderSocketId).to(activeConversationRoom).emit(
    CHAT_SOCKET_EVENTS.MESSAGE_NEW,
    payload,
  );
  ioInstance.to(senderSocketId).emit(CHAT_SOCKET_EVENTS.MESSAGE_SENT, payload);
};

const emitConversationSummaryUpdate = async (conversationId, participantIds) => {
  await Promise.all(
    participantIds.map(async (participantId) => {
      const participant = await User.findById(participantId);

      if (!participant) {
        return;
      }

      const summary = await getConversationSummaryForUser(participant, conversationId);
      ioInstance.to(userRoom(participantId)).emit(CHAT_SOCKET_EVENTS.CONVERSATION_UPDATE, {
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
      origin: getCorsOriginMatcher(),
      credentials: true,
    },
    transports: ["websocket", "polling"],
    allowUpgrades: true,
    pingTimeout: env.socketPingTimeout,
    pingInterval: env.socketPingInterval,
    connectTimeout: env.socketConnectTimeout,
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
      socket.data.joinedConversations = new Set();
      socketLog("auth:success", {
        socketId: socket.id,
        userId: currentUser._id.toString(),
      });
      next();
    } catch (error) {
      socketLog("auth:error", {
        socketId: socket.id,
        message: error.message,
      });
      next(error);
    }
  });

  ioInstance.on("connection", (socket) => {
    const currentUser = socket.data.currentUser;
    const currentUserId = currentUser._id.toString();
    const currentUserRoom = userRoom(currentUserId);
    const onlineSocketCount = trackOnlineUser(currentUserId, socket.id);
    joinTrackedRoom(socket, currentUserRoom, "connection");

    socketLog("connection", {
      socketId: socket.id,
      userId: currentUserId,
      onlineSocketCount,
      joinedRooms: getSocketRooms(socket),
    });

    socket.on(CHAT_SOCKET_EVENTS.HEALTH_CHECK, (payload = {}, ack) => {
      ack?.({
        success: true,
        data: {
          socketId: socket.id,
          userId: currentUserId,
          serverTime: new Date().toISOString(),
          rooms: getSocketRooms(socket),
          requestedAt: payload?.requestedAt || null,
        },
      });
    });

    socket.on(CHAT_SOCKET_EVENTS.JOIN, async (payload = {}, ack) => {
      try {
        const result = await openConversation(currentUser, payload.conversationId, {
          messageLimit: payload.messageLimit,
        });
        const nextConversationRoom = conversationRoom(payload.conversationId);
        joinTrackedRoom(socket, nextConversationRoom, "chat:join");
        socket.data.joinedConversations.add(payload.conversationId);
        ack?.({ success: true, data: result });

        if (result.readState?.updated) {
          socket.to(nextConversationRoom).emit(
            CHAT_SOCKET_EVENTS.MESSAGE_STATUS,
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
        socketLog("join:error", {
          socketId: socket.id,
          userId: currentUserId,
          conversationId: payload.conversationId,
          message: error.message,
        });
        ack?.({ success: false, message: error.message || "Failed to join conversation." });
      }
    });

    socket.on(CHAT_SOCKET_EVENTS.LEAVE, (payload = {}) => {
      if (payload.conversationId) {
        leaveTrackedRoom(socket, conversationRoom(payload.conversationId), "chat:leave");
        socket.data.joinedConversations.delete(payload.conversationId);
      }
    });

    socket.on(CHAT_SOCKET_EVENTS.TYPING, async (payload = {}) => {
      if (!payload.conversationId) {
        return;
      }

      socketLog("emit:typing", {
        socketId: socket.id,
        userId: currentUserId,
        conversationId: payload.conversationId,
        isTyping: Boolean(payload.isTyping),
      });

      socket.to(conversationRoom(payload.conversationId)).emit(CHAT_SOCKET_EVENTS.TYPING, {
        conversationId: payload.conversationId,
        isTyping: Boolean(payload.isTyping),
        user: buildSocketUser(currentUser),
      });
    });

    socket.on(CHAT_SOCKET_EVENTS.READ, async (payload = {}, ack) => {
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
            CHAT_SOCKET_EVENTS.MESSAGE_STATUS,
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
        socketLog("read:error", {
          socketId: socket.id,
          userId: currentUserId,
          conversationId: payload.conversationId,
          message: error.message,
        });
        ack?.({ success: false, message: error.message || "Failed to update read state." });
      }
    });

    socket.on(CHAT_SOCKET_EVENTS.MESSAGE_SEND, async (payload = {}, ack) => {
      try {
        socketLog("message:send", {
          socketId: socket.id,
          userId: currentUserId,
          conversationId: payload.conversationId,
          clientMessageId: payload.clientMessageId || null,
          connected: socket.connected,
        });
        const result = await sendMessage(currentUser, payload.conversationId, payload);
        const senderId = currentUser._id.toString();
        const resolvedConversationId = result.message.conversationId;
        let conversationSummary = await getConversationSummaryForUser(
          currentUser,
          resolvedConversationId,
        );
        const recipientIds = conversationSummary.participants
          .map((participant) => participant.id)
          .filter((participantId) => participantId !== senderId);

        for (const recipientId of recipientIds) {
          const recipientRoom = userRoom(recipientId);
          const roomSize = getRoomSize(recipientRoom);

          socketLog("recipient:presence", {
            socketId: socket.id,
            userId: senderId,
            recipientUserId: recipientId,
            recipientRoom,
            recipientRoomSize: roomSize,
            online: roomSize > 0,
          });

          if (!roomSize) {
            continue;
          }

          const recipientUser = await User.findById(recipientId);

          if (!recipientUser) {
            continue;
          }

          await markConversationAsDelivered(
            recipientUser,
            resolvedConversationId,
            result.message.createdAt,
          );
        }

        const offlineRecipientIds = recipientIds.filter(
          (recipientId) => getRoomSize(userRoom(recipientId)) === 0,
        );

        conversationSummary = await getConversationSummaryForUser(
          currentUser,
          resolvedConversationId,
        );
        const realtimePayload = {
          conversationId: resolvedConversationId,
          conversation: conversationSummary,
          session: result.session,
          message: result.message,
          meta: {
            clientMessageId:
              typeof payload.clientMessageId === "string" && payload.clientMessageId.trim()
                ? payload.clientMessageId.trim()
                : null,
            sourceSocketId: socket.id,
            emittedAt: new Date().toISOString(),
          },
        };

        await emitConversationRefresh(conversationSummary, currentUser, realtimePayload, socket.id);

        if (offlineRecipientIds.length > 0) {
          await sendChatPushNotifications(
            {
              _id: resolvedConversationId,
              participants: recipientIds,
            },
            currentUser,
            result.message,
            { recipientIds: offlineRecipientIds },
          );
        }

        if (recipientIds.length > 0) {
          ioInstance.to(socket.id).emit(
            CHAT_SOCKET_EVENTS.MESSAGE_STATUS,
            buildStatusPayload({
              conversationId: resolvedConversationId,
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
              clientMessageId: realtimePayload.meta.clientMessageId,
            }),
          );
          await emitConversationSummaryUpdate(resolvedConversationId, [
            senderId,
            ...recipientIds,
          ]);
        }
        ioInstance.to(conversationRoom(resolvedConversationId)).emit(CHAT_SOCKET_EVENTS.TYPING, {
          conversationId: resolvedConversationId,
          isTyping: false,
          user: buildSocketUser(currentUser),
        });

        ack?.({ success: true, data: realtimePayload });
      } catch (error) {
        socketLog("message:error", {
          socketId: socket.id,
          userId: currentUserId,
          conversationId: payload.conversationId,
          clientMessageId: payload.clientMessageId || null,
          message: error.message,
        });
        ack?.({ success: false, message: error.message || "Failed to send realtime message." });
      }
    });

    socket.on("disconnecting", (reason) => {
      socketLog("disconnecting", {
        socketId: socket.id,
        userId: currentUserId,
        reason,
        joinedRooms: getSocketRooms(socket),
      });
    });

    socket.on("disconnect", (reason) => {
      const remainingSockets = untrackOnlineUser(currentUserId, socket.id);
      socketLog("disconnect", {
        socketId: socket.id,
        userId: currentUserId,
        reason,
        remainingSockets,
        userOnline: remainingSockets > 0,
      });
    });
  });

  return ioInstance;
};

export const getChatSocket = () => ioInstance;

export const getOnlineSocketCount = (userId) =>
  onlineUsers.get(String(userId))?.size || 0;
