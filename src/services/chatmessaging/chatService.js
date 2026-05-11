import mongoose from "mongoose";
import ChatSession from "../../models/chatmessaging/chatSessionModel.js";
import Conversation from "../../models/chatmessaging/conversationModel.js";
import Message from "../../models/chatmessaging/messageModel.js";
import User from "../../models/userModel.js";

const { Types } = mongoose;

const DEFAULT_CONVERSATION_LIMIT = 20;
const DEFAULT_SESSION_LIMIT = 20;
const DEFAULT_MESSAGE_LIMIT = 50;
const MAX_LIMIT = 100;

const clampLimit = (value, fallback) => {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return Math.min(parsed, MAX_LIMIT);
};

const ensureObjectId = (value, fieldName) => {
  if (!Types.ObjectId.isValid(value)) {
    throw new Error(`Invalid ${fieldName}.`);
  }

  return new Types.ObjectId(value);
};

const idsEqual = (left, right) => String(left) === String(right);

const buildConversationKey = (userAId, userBId) =>
  [String(userAId), String(userBId)].sort().join(":");

const getParticipantState = (conversation, userId) =>
  conversation.participantStates.find((state) => idsEqual(state.userId, userId));

const getSessionVisibility = (session, userId) =>
  session.visibility.find((entry) => idsEqual(entry.userId, userId));

const getMessageVisibility = (message, userId) =>
  message.visibility.find((entry) => idsEqual(entry.userId, userId));

const normalizeMessageText = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim();
};

const buildMessagePreview = (message) => {
  if (message.deletedForEveryoneAt) {
    return "Message deleted";
  }

  if (message.type === "emoji") {
    return message.text.slice(0, 80);
  }

  if (message.type === "image") {
    return message.text ? message.text.slice(0, 160) : "Photo";
  }

  if (message.type === "text") {
    return message.text.slice(0, 160);
  }

  if (message.type === "media") {
    return message.text ? message.text.slice(0, 160) : "Media message";
  }

  return message.text.slice(0, 160);
};

const toUserSummary = (user) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid,
  email: user.email,
  displayName: user.displayName,
  photoURL: user.photoURL,
});

const toDirectoryUserSummary = (user, conversation = null) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid,
  email: user.email,
  displayName: user.displayName,
  photoURL: user.photoURL,
  existingConversationId: conversation?._id?.toString() || null,
  lastLoginAt: user.lastLoginAt,
});

const toConversationSummary = (conversation, currentUserId, usersById, visibleLastMessage = null) => {
  const state = getParticipantState(conversation, currentUserId);
  const otherParticipantId = conversation.participants.find((participantId) => !idsEqual(participantId, currentUserId));
  const otherParticipant = usersById.get(String(otherParticipantId));
  const otherParticipantState = otherParticipantId
    ? getParticipantState(conversation, otherParticipantId)
    : null;

  return {
    id: conversation._id.toString(),
    conversationKey: conversation.conversationKey,
    participants: conversation.participants.map((participantId) => {
      const user = usersById.get(String(participantId));
      return user ? toUserSummary(user) : { id: String(participantId) };
    }),
    otherParticipant: otherParticipant ? toUserSummary(otherParticipant) : { id: String(otherParticipantId) },
    lastMessage: visibleLastMessage
      ? {
          messageId: String(visibleLastMessage._id),
          sessionId: String(visibleLastMessage.sessionId),
          senderId: String(visibleLastMessage.senderId),
          type: visibleLastMessage.type,
          textPreview: buildMessagePreview(visibleLastMessage),
          createdAt: visibleLastMessage.createdAt,
        }
      : conversation.lastMessage?.messageId
      ? {
          messageId: String(conversation.lastMessage.messageId),
          sessionId: conversation.lastMessage.sessionId ? String(conversation.lastMessage.sessionId) : null,
          senderId: conversation.lastMessage.senderId ? String(conversation.lastMessage.senderId) : null,
          type: conversation.lastMessage.type,
          textPreview: conversation.lastMessage.textPreview,
          createdAt: conversation.lastMessage.createdAt,
        }
      : null,
    unreadCount: state?.unreadCount || 0,
    isVisible: state?.isVisible ?? true,
    clearedAt: state?.clearedAt || null,
    otherParticipantLastReadAt: otherParticipantState?.lastReadMessageAt || null,
    otherParticipantLastDeliveredAt: otherParticipantState?.lastDeliveredMessageAt || null,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };
};

const toSessionResponse = (session) => ({
  id: session._id.toString(),
  conversationId: session.conversationId.toString(),
  createdBy: session.createdBy.toString(),
  title: session.title,
  messageCount: session.messageCount,
  lastMessageAt: session.lastMessageAt,
  lastMessageId: session.lastMessageId ? session.lastMessageId.toString() : null,
  createdAt: session.createdAt,
  updatedAt: session.updatedAt,
});

const toMessageResponse = (message, currentUserId, conversation = null) => {
  const selfVisibility = getMessageVisibility(message, currentUserId);
  const otherParticipantState = conversation
    ? conversation.participantStates.find((state) => !idsEqual(state.userId, currentUserId))
    : null;
  const seenAt =
    otherParticipantState?.lastReadMessageAt &&
    idsEqual(message.senderId, currentUserId) &&
    new Date(otherParticipantState.lastReadMessageAt).getTime() >=
      new Date(message.createdAt).getTime()
      ? otherParticipantState.lastReadMessageAt
      : null;
  const deliveredAt =
    otherParticipantState?.lastDeliveredMessageAt &&
    idsEqual(message.senderId, currentUserId) &&
    new Date(otherParticipantState.lastDeliveredMessageAt).getTime() >=
      new Date(message.createdAt).getTime()
      ? otherParticipantState.lastDeliveredMessageAt
      : null;

  return {
    id: message._id.toString(),
    conversationId: message.conversationId.toString(),
    sessionId: message.sessionId.toString(),
    senderId: message.senderId.toString(),
    type: message.type,
    text: message.deletedForEveryoneAt ? "" : message.text,
    attachments: message.deletedForEveryoneAt ? [] : message.attachments,
    editedAt: message.editedAt,
    deletedForEveryoneAt: message.deletedForEveryoneAt,
    deletedForEveryoneBy: message.deletedForEveryoneBy ? message.deletedForEveryoneBy.toString() : null,
    deletedForSelfAt: selfVisibility?.deletedForSelfAt || null,
    deliveryStatus: seenAt ? "seen" : deliveredAt ? "received" : "sent",
    deliveredAt,
    seenAt,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
};

const applyConversationCursor = async (cursorId) => {
  if (!cursorId) {
    return null;
  }

  const cursorConversation = await Conversation.findById(cursorId).select("_id updatedAt").lean();

  if (!cursorConversation) {
    throw new Error("Invalid conversation cursor.");
  }

  return {
    $or: [
      { updatedAt: { $lt: cursorConversation.updatedAt } },
      {
        updatedAt: cursorConversation.updatedAt,
        _id: { $lt: cursorConversation._id },
      },
    ],
  };
};

const applySessionCursor = async (cursorId) => {
  if (!cursorId) {
    return null;
  }

  const cursorSession = await ChatSession.findById(cursorId).select("_id updatedAt").lean();

  if (!cursorSession) {
    throw new Error("Invalid session cursor.");
  }

  return {
    $or: [
      { updatedAt: { $lt: cursorSession.updatedAt } },
      {
        updatedAt: cursorSession.updatedAt,
        _id: { $lt: cursorSession._id },
      },
    ],
  };
};

const applyMessageCursor = async (cursorId) => {
  if (!cursorId) {
    return null;
  }

  const cursorMessage = await Message.findById(cursorId).select("_id createdAt").lean();

  if (!cursorMessage) {
    throw new Error("Invalid message cursor.");
  }

  return {
    $or: [
      { createdAt: { $lt: cursorMessage.createdAt } },
      {
        createdAt: cursorMessage.createdAt,
        _id: { $lt: cursorMessage._id },
      },
    ],
  };
};

const loadParticipantUsers = async (participantIds) => {
  const users = await User.find({ _id: { $in: participantIds } });
  return new Map(users.map((user) => [String(user._id), user]));
};

const assertConversationParticipant = (conversation, userId) => {
  const isParticipant = conversation.participants.some((participantId) => idsEqual(participantId, userId));

  if (!isParticipant) {
    throw new Error("You are not a participant in this conversation.");
  }
};

const restoreParticipantState = (conversation, userId, options = {}) => {
  const state = getParticipantState(conversation, userId);

  if (!state) {
    return;
  }

  state.isVisible = true;

  if (options.resetUnreadCount) {
    state.unreadCount = 0;
  }

  if (options.markReadAt) {
    state.lastReadMessageAt = options.markReadAt;
    state.lastDeliveredMessageAt = options.markReadAt;
  }
};

const hasUnreadMessagesForParticipant = (conversation, userId, lastReadAt = null) => {
  const participantState = getParticipantState(conversation, userId);
  const lastMessageCreatedAt = conversation.lastMessage?.createdAt || null;
  const lastMessageSenderId = conversation.lastMessage?.senderId || null;

  if (participantState?.unreadCount > 0) {
    return true;
  }

  if (!lastMessageCreatedAt || !lastMessageSenderId || idsEqual(lastMessageSenderId, userId)) {
    return false;
  }

  if (!lastReadAt) {
    return true;
  }

  return new Date(lastMessageCreatedAt).getTime() > new Date(lastReadAt).getTime();
};

const updateParticipantDeliveryState = (conversation, userId, deliveredAt) => {
  const state = getParticipantState(conversation, userId);

  if (!state) {
    return false;
  }

  const nextDeliveredAt = deliveredAt ? new Date(deliveredAt) : new Date();

  if (
    state.lastDeliveredMessageAt &&
    new Date(state.lastDeliveredMessageAt).getTime() >= nextDeliveredAt.getTime()
  ) {
    return false;
  }

  state.lastDeliveredMessageAt = nextDeliveredAt;
  return true;
};

const restoreSessionVisibilityForAll = (session, participantIds) => {
  participantIds.forEach((participantId) => {
    const visibility = getSessionVisibility(session, participantId);

    if (visibility) {
      visibility.isDeleted = false;
      visibility.deletedAt = null;
      return;
    }

    session.visibility.push({
      userId: participantId,
      isDeleted: false,
      deletedAt: null,
    });
  });
};

const isConversationDocument = (value) =>
  Boolean(value && typeof value === "object" && value._id && value.participants && value.participantStates);

const ensureConversation = async (currentUserId, otherUserId) => {
  if (idsEqual(currentUserId, otherUserId)) {
    throw new Error("You cannot create a conversation with yourself.");
  }

  const participantIds = [String(currentUserId), String(otherUserId)].sort();
  const conversationKey = buildConversationKey(participantIds[0], participantIds[1]);
  let conversation = null;

  try {
    conversation = await Conversation.findOneAndUpdate(
      { conversationKey },
      {
        $setOnInsert: {
          conversationKey,
          participants: participantIds.map((participantId) => new Types.ObjectId(participantId)),
          participantStates: participantIds.map((participantId) => ({
            userId: new Types.ObjectId(participantId),
            isVisible: true,
            clearedAt: null,
            unreadCount: 0,
            lastReadMessageAt: null,
          })),
        },
      },
      {
        returnDocument: 'after',
        upsert: true,
        setDefaultsOnInsert: true,
      },
    );
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    conversation = await Conversation.findOne({ conversationKey });
  }

  if (!conversation) {
    conversation = await Conversation.create({
      conversationKey,
      participants: participantIds.map((participantId) => new Types.ObjectId(participantId)),
      participantStates: participantIds.map((participantId) => ({
        userId: new Types.ObjectId(participantId),
        isVisible: true,
        clearedAt: null,
        unreadCount: 0,
        lastReadMessageAt: null,
      })),
    });
  }

  restoreParticipantState(conversation, currentUserId);
  await conversation.save();

  return conversation;
};

const resolveOtherUser = async (otherUserId) => {
  const parsedOtherUserId = ensureObjectId(otherUserId, "participant user id");
  const user = await User.findById(parsedOtherUserId);

  if (!user) {
    throw new Error("Target user not found.");
  }

  return user;
};

const getActiveSessionForConversation = async (conversationId, currentUserId) => {
  const session = await ChatSession.findOne({
    conversationId,
    visibility: { $elemMatch: { userId: currentUserId, isDeleted: false } },
  }).sort({ updatedAt: -1, _id: -1 });

  return session;
};

const createSessionDocument = async (conversation, currentUserId, title = "") =>
  ChatSession.create({
    conversationId: conversation._id,
    createdBy: currentUserId,
    title: typeof title === "string" ? title.trim() : "",
    visibility: conversation.participants.map((participantId) => ({
      userId: participantId,
      isDeleted: false,
      deletedAt: null,
    })),
  });

const getVisibleMessageFilter = (userId, clearedAt) => {
  const filter = {
    deletedForEveryoneAt: null,
    visibility: { $elemMatch: { userId, deletedForSelfAt: null } },
  };

  if (clearedAt) {
    filter.createdAt = { $gt: clearedAt };
  }

  return filter;
};

const findLatestVisibleMessage = async (conversation, currentUserId, clearedAtOverride = undefined) => {
  const participantState = getParticipantState(conversation, currentUserId);
  const clearedAt = clearedAtOverride === undefined ? participantState?.clearedAt || null : clearedAtOverride;
  const match = {
    conversationId: conversation._id,
    ...getVisibleMessageFilter(currentUserId, clearedAt),
  };

  const messages = await Message.aggregate([
    { $match: match },
    {
      $lookup: {
        from: "chatsessions",
        localField: "sessionId",
        foreignField: "_id",
        as: "session",
      },
    },
    { $unwind: "$session" },
    {
      $match: {
        "session.visibility": {
          $elemMatch: {
            userId: currentUserId,
            isDeleted: false,
          },
        },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 1 },
  ]);

  return messages[0] || null;
};

const getConversationDocumentForUser = async (currentUser, conversationId) => {
  const conversation = await Conversation.findById(ensureObjectId(conversationId, "conversation id"));

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);
  return conversation;
};

export const listChatUsers = async (currentUser, query = {}) => {
  const limit = clampLimit(query.limit, DEFAULT_CONVERSATION_LIMIT);
  const searchTerm = typeof query.search === "string" ? query.search.trim() : "";
  const userFilter = {
    _id: { $ne: currentUser._id },
  };

  if (searchTerm) {
    userFilter.$or = [
      { displayName: { $regex: searchTerm, $options: "i" } },
      { email: { $regex: searchTerm, $options: "i" } },
    ];
  }

  const users = await User.find(userFilter)
    .sort({ lastLoginAt: -1, updatedAt: -1 })
    .limit(limit);

  const conversationKeys = users.map((user) => buildConversationKey(currentUser._id, user._id));
  const conversations = await Conversation.find({
    conversationKey: { $in: conversationKeys },
  }).select("_id conversationKey");
  const conversationMap = new Map(
    conversations.map((conversation) => [conversation.conversationKey, conversation]),
  );

  return users.map((user) =>
    toDirectoryUserSummary(
      user,
      conversationMap.get(buildConversationKey(currentUser._id, user._id)) || null,
    ),
  );
};

export const getConversationSummaryForUser = async (currentUser, conversationId) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const usersById = await loadParticipantUsers(conversation.participants);
  const visibleLastMessage = await findLatestVisibleMessage(conversation, currentUser._id);

  return toConversationSummary(conversation, currentUser._id, usersById, visibleLastMessage);
};

export const startConversation = async (currentUser, participantUserId) => {
  const otherUser = await resolveOtherUser(participantUserId);
  const conversation = await ensureConversation(currentUser._id, otherUser._id);
  const usersById = await loadParticipantUsers(conversation.participants);
  const visibleLastMessage = await findLatestVisibleMessage(conversation, currentUser._id);

  return toConversationSummary(conversation, currentUser._id, usersById, visibleLastMessage);
};

export const listConversations = async (currentUser, query = {}) => {
  const limit = clampLimit(query.limit, DEFAULT_CONVERSATION_LIMIT);
  const cursorFilter = await applyConversationCursor(query.cursor);

  const filter = {
    participantStates: {
      $elemMatch: {
        userId: currentUser._id,
        isVisible: true,
      },
    },
  };

  if (cursorFilter) {
    Object.assign(filter, cursorFilter);
  }

  const conversations = await Conversation.find(filter)
    .sort({ updatedAt: -1, _id: -1 })
    .limit(limit + 1);

  const hasMore = conversations.length > limit;
  const pageItems = hasMore ? conversations.slice(0, limit) : conversations;
  const participantIds = [...new Set(pageItems.flatMap((conversation) => conversation.participants.map(String)))];
  const [usersById, visibleMessages] = await Promise.all([
    loadParticipantUsers(participantIds),
    Promise.all(
      pageItems.map((conversation) => findLatestVisibleMessage(conversation, currentUser._id)),
    ),
  ]);

  return {
    items: pageItems.map((conversation, index) =>
      toConversationSummary(conversation, currentUser._id, usersById, visibleMessages[index]),
    ),
    nextCursor: hasMore ? pageItems[pageItems.length - 1]._id.toString() : null,
  };
};

export const openConversation = async (currentUser, conversationId, query = {}) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);

  const participantState = getParticipantState(conversation, currentUser._id);
  const clearedAt = participantState?.clearedAt || null;
  const previousReadAt = participantState?.lastReadMessageAt || null;
  const nextReadAt = new Date();
  const shouldUpdateReadState = hasUnreadMessagesForParticipant(
    conversation,
    currentUser._id,
    previousReadAt,
  );

  restoreParticipantState(conversation, currentUser._id, {
    resetUnreadCount: true,
    markReadAt: shouldUpdateReadState ? nextReadAt : undefined,
  });
  await conversation.save();

  const [usersById, sessionsResult, messagesResult, visibleLastMessage] = await Promise.all([
    loadParticipantUsers(conversation.participants),
    listSessionsForConversation(currentUser, conversation, query),
    listMessagesForConversation(currentUser, conversation, query, clearedAt),
    findLatestVisibleMessage(conversation, currentUser._id, clearedAt),
  ]);

  return {
    conversation: toConversationSummary(conversation, currentUser._id, usersById, visibleLastMessage),
    sessions: sessionsResult,
    messages: messagesResult,
    readState: {
      updated: shouldUpdateReadState,
      lastReadAt: shouldUpdateReadState ? nextReadAt : previousReadAt,
    },
  };
};

export const markConversationAsRead = async (currentUser, conversationId, readAt = new Date()) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const participantState = getParticipantState(conversation, currentUser._id);

  if (!participantState) {
    throw new Error("Conversation state not found for current user.");
  }

  const nextReadAt = new Date(readAt);
  const previousReadAt = participantState.lastReadMessageAt || null;
  const didUpdate =
    hasUnreadMessagesForParticipant(conversation, currentUser._id, previousReadAt) &&
    (!previousReadAt || new Date(previousReadAt).getTime() < nextReadAt.getTime());

  restoreParticipantState(conversation, currentUser._id, {
    resetUnreadCount: true,
    markReadAt: nextReadAt,
  });

  await conversation.save();

  const usersById = await loadParticipantUsers(conversation.participants);
  const visibleLastMessage = await findLatestVisibleMessage(conversation, currentUser._id);

  return {
    conversation,
    summary: toConversationSummary(conversation, currentUser._id, usersById, visibleLastMessage),
    updated: didUpdate,
    lastReadAt: nextReadAt,
  };
};

export const markConversationAsDelivered = async (
  currentUser,
  conversationId,
  deliveredAt = new Date(),
) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const didUpdate = updateParticipantDeliveryState(
    conversation,
    currentUser._id,
    deliveredAt,
  );

  if (!didUpdate) {
    const usersById = await loadParticipantUsers(conversation.participants);
    const visibleLastMessage = await findLatestVisibleMessage(conversation, currentUser._id);

    return {
      conversation,
      summary: toConversationSummary(conversation, currentUser._id, usersById, visibleLastMessage),
      updated: false,
      lastDeliveredAt: conversation.participantStates.find((state) =>
        idsEqual(state.userId, currentUser._id),
      )?.lastDeliveredMessageAt || null,
    };
  }

  await conversation.save();

  const usersById = await loadParticipantUsers(conversation.participants);
  const visibleLastMessage = await findLatestVisibleMessage(conversation, currentUser._id);

  return {
    conversation,
    summary: toConversationSummary(conversation, currentUser._id, usersById, visibleLastMessage),
    updated: true,
    lastDeliveredAt: deliveredAt,
  };
};

export const listSessionsForConversation = async (currentUser, conversationOrId, query = {}) => {
  const conversation = isConversationDocument(conversationOrId)
    ? conversationOrId
    : await Conversation.findById(conversationOrId);
  const conversationId = conversation?._id || ensureObjectId(conversationOrId, "conversation id");
  const limit = clampLimit(query.sessionLimit, DEFAULT_SESSION_LIMIT);
  const cursorFilter = await applySessionCursor(query.sessionCursor);

  const filter = {
    conversationId,
    visibility: { $elemMatch: { userId: currentUser._id, isDeleted: false } },
  };

  if (cursorFilter) {
    Object.assign(filter, cursorFilter);
  }

  const sessions = await ChatSession.find(filter)
    .sort({ updatedAt: -1, _id: -1 })
    .limit(limit + 1);

  const hasMore = sessions.length > limit;
  const pageItems = hasMore ? sessions.slice(0, limit) : sessions;

  return {
    items: pageItems.map(toSessionResponse),
    nextCursor: hasMore ? pageItems[pageItems.length - 1]._id.toString() : null,
  };
};

export const listMessagesForConversation = async (
  currentUser,
  conversationOrId,
  query = {},
  clearedAtOverride = undefined,
) => {
  const conversation = isConversationDocument(conversationOrId)
    ? conversationOrId
    : await Conversation.findById(conversationOrId);

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  const participantState = getParticipantState(conversation, currentUser._id);
  const clearedAt = clearedAtOverride === undefined ? participantState?.clearedAt || null : clearedAtOverride;
  const limit = clampLimit(query.messageLimit, DEFAULT_MESSAGE_LIMIT);
  const cursorFilter = await applyMessageCursor(query.messageCursor);
  const filter = {
    conversationId: conversation._id,
    ...getVisibleMessageFilter(currentUser._id, clearedAt),
  };

  if (query.sessionId) {
    filter.sessionId = ensureObjectId(query.sessionId, "session id");
  }

  if (cursorFilter) {
    Object.assign(filter, cursorFilter);
  }

  const messages = await Message.aggregate([
    { $match: filter },
    {
      $lookup: {
        from: "chatsessions",
        localField: "sessionId",
        foreignField: "_id",
        as: "session",
      },
    },
    { $unwind: "$session" },
    {
      $match: {
        "session.visibility": {
          $elemMatch: {
            userId: currentUser._id,
            isDeleted: false,
          },
        },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: limit + 1 },
  ]);

  const hasMore = messages.length > limit;
  const pageItems = hasMore ? messages.slice(0, limit) : messages;

  return {
    items: pageItems
      .map((message) => toMessageResponse(message, currentUser._id, conversation))
      .reverse(),
    nextCursor: hasMore ? pageItems[pageItems.length - 1]._id.toString() : null,
  };
};

export const createSession = async (currentUser, conversationId, payload = {}) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);

  const session = await createSessionDocument(conversation, currentUser._id, payload.title);
  return toSessionResponse(session);
};

export const sendMessage = async (currentUser, conversationId, payload = {}) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);

  const text = normalizeMessageText(payload.text);
  const attachments = Array.isArray(payload.attachments)
    ? payload.attachments
        .filter((attachment) => attachment && typeof attachment === "object")
        .map((attachment) => ({
          kind:
            attachment.kind === "video" || attachment.kind === "file"
              ? attachment.kind
              : "image",
          url: typeof attachment.url === "string" ? attachment.url.trim() : "",
          thumbnailUrl:
            typeof attachment.thumbnailUrl === "string"
              ? attachment.thumbnailUrl.trim()
              : "",
          mimeType:
            typeof attachment.mimeType === "string"
              ? attachment.mimeType.trim()
              : "",
          fileName:
            typeof attachment.fileName === "string"
              ? attachment.fileName.trim()
              : "",
          size: Number(attachment.size || 0),
          width: attachment.width ? Number(attachment.width) : null,
          height: attachment.height ? Number(attachment.height) : null,
          duration: attachment.duration ? Number(attachment.duration) : null,
          publicId:
            typeof attachment.publicId === "string"
              ? attachment.publicId.trim()
              : "",
          resourceType:
            typeof attachment.resourceType === "string"
              ? attachment.resourceType.trim()
              : "image",
        }))
        .filter((attachment) => attachment.url)
    : [];
  const isEmojiMessage =
    payload.type === "emoji" ||
    (typeof payload.text === "string" &&
      text &&
      !attachments.length &&
      /^\p{Emoji_Presentation}|\p{Extended_Pictographic}/u.test(
        text.replace(/\s+/g, ""),
      ));
  const type = attachments.length
    ? attachments.every((attachment) => attachment.kind === "image")
      ? text
        ? "media"
        : "image"
      : "media"
    : isEmojiMessage
    ? "emoji"
    : payload.type === "media"
    ? "media"
    : "text";

  if (!text && attachments.length === 0) {
    throw new Error("Message text or attachments are required.");
  }

  let session = null;

  if (payload.sessionId) {
    session = await ChatSession.findById(ensureObjectId(payload.sessionId, "session id"));

    if (!session || !idsEqual(session.conversationId, conversation._id)) {
      throw new Error("Session not found for this conversation.");
    }
  } else {
    session = await getActiveSessionForConversation(conversation._id, currentUser._id);
  }

  if (!session) {
    session = await createSessionDocument(conversation, currentUser._id, payload.sessionTitle);
  }

  restoreSessionVisibilityForAll(session, conversation.participants);

  const message = await Message.create({
    conversationId: conversation._id,
    sessionId: session._id,
    senderId: currentUser._id,
    type,
    text,
    normalizedText: text.toLowerCase(),
    attachments,
    visibility: conversation.participants.map((participantId) => ({
      userId: participantId,
      deletedForSelfAt: null,
    })),
  });

  session.lastMessageAt = message.createdAt;
  session.lastMessageId = message._id;
  session.messageCount += 1;
  await session.save();

  conversation.lastMessage = {
    messageId: message._id,
    sessionId: session._id,
    senderId: currentUser._id,
    type: message.type,
    textPreview: buildMessagePreview(message),
    createdAt: message.createdAt,
  };

  conversation.participantStates.forEach((state) => {
    state.isVisible = true;

    if (idsEqual(state.userId, currentUser._id)) {
      state.unreadCount = 0;
      state.lastReadMessageAt = message.createdAt;
      state.lastDeliveredMessageAt = message.createdAt;
      return;
    }

    state.unreadCount += 1;
  });

  await conversation.save();

  return {
    session: toSessionResponse(session),
    message: toMessageResponse(message, currentUser._id, conversation),
  };
};

export const editMessage = async (currentUser, messageId, payload = {}) => {
  const message = await Message.findById(ensureObjectId(messageId, "message id"));

  if (!message) {
    throw new Error("Message not found.");
  }

  if (!idsEqual(message.senderId, currentUser._id)) {
    throw new Error("Only the sender can edit this message.");
  }

  if (message.deletedForEveryoneAt) {
    throw new Error("A globally deleted message cannot be edited.");
  }

  const nextText = normalizeMessageText(payload.text);

  if (!nextText) {
    throw new Error("Edited message text is required.");
  }

  message.text = nextText;
  message.normalizedText = nextText.toLowerCase();
  message.editedAt = new Date();
  await message.save();

  const conversation = await Conversation.findById(message.conversationId);

  if (conversation && idsEqual(conversation.lastMessage?.messageId, message._id)) {
    conversation.lastMessage.textPreview = buildMessagePreview(message);
    await conversation.save();
  }

  return toMessageResponse(message, currentUser._id, conversation);
};

export const deleteMessageForSelf = async (currentUser, messageId) => {
  const message = await Message.findById(ensureObjectId(messageId, "message id"));

  if (!message) {
    throw new Error("Message not found.");
  }

  const conversation = await Conversation.findById(message.conversationId);

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);

  let visibility = getMessageVisibility(message, currentUser._id);

  if (!visibility) {
    message.visibility.push({
      userId: currentUser._id,
      deletedForSelfAt: new Date(),
    });
  } else {
    visibility.deletedForSelfAt = new Date();
  }

  await message.save();

  return {
    messageId: message._id.toString(),
    deletedForSelfAt: getMessageVisibility(message, currentUser._id)?.deletedForSelfAt || null,
  };
};

export const deleteMessageForEveryone = async (currentUser, messageId) => {
  const message = await Message.findById(ensureObjectId(messageId, "message id"));

  if (!message) {
    throw new Error("Message not found.");
  }

  const conversation = await Conversation.findById(message.conversationId);

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);

  if (!idsEqual(message.senderId, currentUser._id)) {
    throw new Error("Only the sender can delete this message for everyone.");
  }

  message.deletedForEveryoneAt = new Date();
  message.deletedForEveryoneBy = currentUser._id;
  message.text = "";
  message.normalizedText = "";
  message.attachments = [];
  await message.save();

  if (conversation && idsEqual(conversation.lastMessage?.messageId, message._id)) {
    conversation.lastMessage.textPreview = "Message deleted";
    await conversation.save();
  }

  return {
    messageId: message._id.toString(),
    deletedForEveryoneAt: message.deletedForEveryoneAt,
  };
};

export const deleteSessionForSelf = async (currentUser, sessionId) => {
  const session = await ChatSession.findById(ensureObjectId(sessionId, "session id"));

  if (!session) {
    throw new Error("Session not found.");
  }

  const conversation = await Conversation.findById(session.conversationId);

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);

  let visibility = getSessionVisibility(session, currentUser._id);

  if (!visibility) {
    session.visibility.push({
      userId: currentUser._id,
      isDeleted: true,
      deletedAt: new Date(),
    });
  } else {
    visibility.isDeleted = true;
    visibility.deletedAt = new Date();
  }

  await session.save();

  return {
    sessionId: session._id.toString(),
    deletedAt: getSessionVisibility(session, currentUser._id)?.deletedAt || null,
  };
};

export const clearConversationForSelf = async (currentUser, conversationId) => {
  const conversation = await Conversation.findById(ensureObjectId(conversationId, "conversation id"));

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);

  const participantState = getParticipantState(conversation, currentUser._id);

  if (!participantState) {
    throw new Error("Conversation state not found for current user.");
  }

  participantState.isVisible = false;
  participantState.clearedAt = new Date();
  participantState.unreadCount = 0;
  participantState.lastReadMessageAt = participantState.clearedAt;
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    clearedAt: participantState.clearedAt,
  };
};

export const pinConversationForSelf = async (currentUser, conversationId) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const participantState = getParticipantState(conversation, currentUser._id);

  if (!participantState) {
    throw new Error("Conversation state not found.");
  }

  participantState.isPinned = !participantState.isPinned;
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    isPinned: participantState.isPinned,
  };
};

export const muteConversationForSelf = async (currentUser, conversationId, type) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const participantState = getParticipantState(conversation, currentUser._id);

  if (!participantState) {
    throw new Error("Conversation state not found.");
  }

  if (type === "messages") {
    participantState.isMutedMessages = !participantState.isMutedMessages;
  } else if (type === "calls") {
    participantState.isMutedCalls = !participantState.isMutedCalls;
  } else {
    throw new Error("Invalid mute type.");
  }

  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    isMutedMessages: participantState.isMutedMessages,
    isMutedCalls: participantState.isMutedCalls,
  };
};
