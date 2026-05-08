import { getChatSocket } from "./chatmessaging/chatSocket.js";

let isCommentSocketRegistered = false;

export const postRoom = (postId) => `post:${postId}`;

export const emitPostRoomEvent = (postId, eventName, payload) => {
  const io = getChatSocket();

  if (!io || !postId || !eventName) {
    return;
  }

  io.to(postRoom(postId.toString())).emit(eventName, payload);
};

export const initializeCommentSocket = () => {
  const io = getChatSocket();

  if (!io || isCommentSocketRegistered) {
    return io;
  }

  isCommentSocketRegistered = true;

  io.on("connection", (socket) => {
    socket.on("join-post", (postId, ack) => {
      if (!postId) {
        ack?.({ success: false, message: "Post id is required." });
        return;
      }

      socket.join(postRoom(postId));
      ack?.({ success: true, room: postRoom(postId) });
    });

    socket.on("leave-post", (postId, ack) => {
      if (!postId) {
        ack?.({ success: false, message: "Post id is required." });
        return;
      }

      socket.leave(postRoom(postId));
      ack?.({ success: true, room: postRoom(postId) });
    });
  });

  return io;
};
