import mongoose from "mongoose";
import Conversation from "../../models/chatmessaging/conversationModel.js";
import User from "../../models/userModel.js";
import UserSettings from "../../models/userSettingsModel.js";
import { sendPushToUser } from "../notificationService.js";

const { Types } = mongoose;

const DEFAULT_CONVERSATION_LIMIT = 20;
const DEFAULT_SESSION_LIMIT = 20;
const DEFAULT_MESSAGE_LIMIT = 50;
const MAX_LIMIT = 100;
const MESSAGING_BLOCKED_ERROR_MESSAGE = "You can no longer message this account.";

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

const normalizeEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const normalizeComparableValue = (value) =>
  value === undefined || value === null ? "" : String(value).trim();

const normalizeLower = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const doesBlockedEntryMatchUser = (entry, user) => {
  const targetUserId = normalizeComparableValue(user?._id);
  const targetFirebaseUid = normalizeComparableValue(user?.firebaseUid);
  const targetEmail = normalizeLower(user?.email);
  const targetDisplayName = normalizeLower(user?.displayName);

  const blockedUserId = normalizeComparableValue(entry?.userId);
  const blockedFirebaseUid = normalizeComparableValue(entry?.firebaseUid);
  const blockedEmail = normalizeLower(entry?.email);
  const blockedUsername = normalizeLower(entry?.username);
  const blockedDisplayName = normalizeLower(entry?.displayName);

  return (
    (blockedUserId && blockedUserId === targetUserId) ||
    (blockedFirebaseUid && blockedFirebaseUid === targetFirebaseUid) ||
    (blockedEmail && blockedEmail === targetEmail) ||
    (blockedUsername && (blockedUsername === targetDisplayName || blockedUsername === targetEmail)) ||
    (blockedDisplayName && blockedDisplayName === targetDisplayName)
  );
};

const isUserBlockedBySettings = (settings, targetUser) => {
  const blockedAccounts = Array.isArray(settings?.blockedAccounts)
    ? settings.blockedAccounts
    : [];

  return blockedAccounts.some((entry) => doesBlockedEntryMatchUser(entry, targetUser));
};

const loadMessagingBlockSettingsByUserId = async (userIds = []) => {
  const uniqueIds = [...new Set(
    userIds
      .map((userId) => normalizeComparableValue(userId))
      .filter((userId) => Types.ObjectId.isValid(userId)),
  )];

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const rows = await UserSettings.find({
    userId: { $in: uniqueIds.map((userId) => new Types.ObjectId(userId)) },
  })
    .select("userId blockedAccounts")
    .lean();

  return new Map(
    rows.map((row) => [normalizeComparableValue(row.userId), row]),
  );
};

const resolveMessagingBlockStateFromSettings = (
  currentUser,
  otherUser,
  settingsByUserId = new Map(),
) => {
  const currentSettings =
    settingsByUserId.get(normalizeComparableValue(currentUser?._id)) || null;
  const otherSettings =
    settingsByUserId.get(normalizeComparableValue(otherUser?._id)) || null;
  const blockedByCurrentUser = isUserBlockedBySettings(currentSettings, otherUser);
  const blockedByOtherUser = isUserBlockedBySettings(otherSettings, currentUser);

  if (blockedByCurrentUser) {
    return {
      messagingBlocked: true,
      messagingBlockedReason: "blocked_by_you",
    };
  }

  if (blockedByOtherUser) {
    return {
      messagingBlocked: true,
      messagingBlockedReason: "blocked_by_other",
    };
  }

  return {
    messagingBlocked: false,
    messagingBlockedReason: null,
  };
};

const resolveMessagingBlockState = async (
  currentUser,
  otherUser,
  settingsByUserId = null,
) => {
  if (!currentUser?._id || !otherUser?._id) {
    return {
      messagingBlocked: false,
      messagingBlockedReason: null,
    };
  }

  if (settingsByUserId instanceof Map) {
    return resolveMessagingBlockStateFromSettings(
      currentUser,
      otherUser,
      settingsByUserId,
    );
  }

  const loadedSettingsByUserId = await loadMessagingBlockSettingsByUserId([
    currentUser._id,
    otherUser._id,
  ]);

  return resolveMessagingBlockStateFromSettings(
    currentUser,
    otherUser,
    loadedSettingsByUserId,
  );
};

const assertMessagingAllowedBetweenUsers = async (
  currentUser,
  otherUser,
  settingsByUserId = null,
) => {
  const blockState = await resolveMessagingBlockState(
    currentUser,
    otherUser,
    settingsByUserId,
  );

  if (blockState.messagingBlocked) {
    throw new Error(MESSAGING_BLOCKED_ERROR_MESSAGE);
  }
};

const getConversationParticipantUserIds = (conversation) => {
  const candidates = [
    Array.isArray(conversation?.participantStates)
      ? conversation.participantStates.map((state) => String(state.userId))
      : [],
    Array.isArray(conversation?.participants)
      ? conversation.participants
          .map((participant) => String(participant))
          .filter((participant) => Types.ObjectId.isValid(participant))
      : [],
  ];

  for (const entries of candidates) {
    const normalized = [...new Set(entries.filter(Boolean))];

    if (normalized.length === 2) {
      return normalized;
    }
  }

  return [];
};

const getConversationParticipantAddresses = (conversation) => {
  const normalized = Array.isArray(conversation?.participants)
    ? conversation.participants.map((participant) => normalizeEmail(participant)).filter(Boolean)
    : [];

  return normalized.length === 2 ? normalized : [];
};

const buildConversationKey = (leftValue, rightValue) =>
  [String(leftValue), String(rightValue)].sort().join(":");

const buildPreferredConversationKey = (leftUser, rightUser) => {
  const leftEmail = normalizeEmail(leftUser?.email);
  const rightEmail = normalizeEmail(rightUser?.email);

  if (leftEmail && rightEmail) {
    return buildConversationKey(leftEmail, rightEmail);
  }

  return buildConversationKey(leftUser?._id, rightUser?._id);
};

const normalizeMessageText = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim();
};

const sortMessagesAsc = (items) =>
  [...items].sort((left, right) => {
    const leftTime = new Date(left.createdAt).getTime();
    const rightTime = new Date(right.createdAt).getTime();

    if (leftTime !== rightTime) {
      return leftTime - rightTime;
    }

    return String(left._id).localeCompare(String(right._id));
  });

const sortMessagesDesc = (items) =>
  sortMessagesAsc(items).reverse();

const sortSessionsDesc = (items) =>
  [...items].sort((left, right) => {
    const leftTime = new Date(left.updatedAt || left.createdAt).getTime();
    const rightTime = new Date(right.updatedAt || right.createdAt).getTime();

    if (leftTime !== rightTime) {
      return rightTime - leftTime;
    }

    return String(right._id).localeCompare(String(left._id));
  });

const buildMessagePreview = (message) => {
  if (!message.isActive || message.deletedForEveryoneAt) {
    return "Message deleted";
  }

  if (message.type === "emoji") {
    return message.text.slice(0, 80);
  }

  if (message.type === "image") {
    return message.text ? message.text.slice(0, 160) : "Photo";
  }

  if (message.type === "shared_content") {
    const label =
      message.sharedContent?.contentType === "profile"
        ? "Profile"
        : message.sharedContent?.contentType === "reel"
        ? "Reel"
        : "Post";
    return message.sharedContent?.caption
      ? `Shared a ${label}: ${message.sharedContent.caption.slice(0, 80)}`
      : `Shared a ${label}`;
  }

  if (message.type === "media") {
    return message.text ? message.text.slice(0, 160) : "Media message";
  }

  return message.text.slice(0, 160);
};

const getPreferredPhotoUrl = (user) =>
  user?.profileImage || user?.photoURL || user?.googlePhotoURL || "";

const toUserSummary = (user) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid,
  email: normalizeEmail(user.email),
  displayName: user.displayName,
  photoURL: getPreferredPhotoUrl(user),
});

const toDirectoryUserSummary = (user, conversation = null) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid,
  email: normalizeEmail(user.email),
  displayName: user.displayName,
  photoURL: getPreferredPhotoUrl(user),
  existingConversationId: conversation?._id?.toString() || null,
  lastLoginAt: user.lastLoginAt,
});

const getParticipantState = (conversation, userId) =>
  conversation.participantStates.find((state) => idsEqual(state.userId, userId));

const getSessionVisibility = (session, userId) =>
  session.visibility.find((entry) => idsEqual(entry.userId, userId));

const getMessageVisibility = (message, userId) =>
  message.visibility.find((entry) => idsEqual(entry.userId, userId));

const getSessionSubdoc = (conversation, sessionId) => {
  const subdoc = conversation.sessions.id(sessionId);
  if (subdoc) {
    return subdoc;
  }

  return conversation.sessions.find((session) => idsEqual(session._id, sessionId)) || null;
};

const getMessageSubdoc = (conversation, messageId) => {
  const subdoc = conversation.messages.id(messageId);
  if (subdoc) {
    return subdoc;
  }

  return conversation.messages.find((message) => idsEqual(message._id, messageId)) || null;
};

const isConversationDocument = (value) =>
  Boolean(value && typeof value === "object" && value._id && Array.isArray(value.participants));

const assertConversationParticipant = (conversation, userId) => {
  const isParticipant = getConversationParticipantUserIds(conversation).some((participantId) =>
    idsEqual(participantId, userId),
  );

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

const loadParticipantUsers = async (participantIds) => {
  const users = await User.find({ _id: { $in: participantIds } });
  return new Map(users.map((user) => [String(user._id), user]));
};

const buildParticipantStateDefaults = (participantId) => ({
  userId: participantId,
  isVisible: true,
  clearedAt: null,
  unreadCount: 0,
  lastReadMessageAt: null,
  lastDeliveredMessageAt: null,
  isPinned: false,
  isMutedMessages: false,
  isMutedCalls: false,
});

const buildNormalizedParticipantState = (participantId, existingState = null) => {
  if (!existingState) {
    return buildParticipantStateDefaults(participantId);
  }

  return {
    userId: participantId,
    isVisible: existingState.isVisible ?? true,
    clearedAt: existingState.clearedAt || null,
    unreadCount: Number.isFinite(existingState.unreadCount)
      ? Math.max(0, existingState.unreadCount)
      : 0,
    lastReadMessageAt: existingState.lastReadMessageAt || null,
    lastDeliveredMessageAt: existingState.lastDeliveredMessageAt || null,
    isPinned: Boolean(existingState.isPinned),
    isMutedMessages: Boolean(existingState.isMutedMessages),
    isMutedCalls: Boolean(existingState.isMutedCalls),
  };
};

const normalizeConversationParticipantCollections = (
  conversation,
  usersById = new Map(),
) => {
  const participantUserIds = getConversationParticipantUserIds(conversation);

  if (participantUserIds.length !== 2) {
    return false;
  }

  let didChange = false;
  const existingStatesById = new Map(
    (conversation.participantStates || []).map((state) => [String(state.userId), state]),
  );

  const nextStates = participantUserIds.map((participantId) => {
    const existingState = existingStatesById.get(String(participantId)) || null;
    return buildNormalizedParticipantState(participantId, existingState);
  });

  if (
    (conversation.participantStates || []).length !== nextStates.length ||
    nextStates.some((state, index) => {
      const currentState = conversation.participantStates?.[index];
      return (
        !currentState ||
        !idsEqual(currentState.userId, state.userId) ||
        Boolean(currentState.isVisible) !== state.isVisible ||
        Number(currentState.unreadCount || 0) !== state.unreadCount ||
        Boolean(currentState.isPinned) !== state.isPinned ||
        Boolean(currentState.isMutedMessages) !== state.isMutedMessages ||
        Boolean(currentState.isMutedCalls) !== state.isMutedCalls ||
        String(currentState.clearedAt || "") !== String(state.clearedAt || "") ||
        String(currentState.lastReadMessageAt || "") !==
          String(state.lastReadMessageAt || "") ||
        String(currentState.lastDeliveredMessageAt || "") !==
          String(state.lastDeliveredMessageAt || "")
      );
    })
  ) {
    conversation.participantStates = nextStates;
    didChange = true;
  }

  const currentParticipantAddresses = getConversationParticipantAddresses(conversation);
  const nextParticipantAddresses = participantUserIds
    .map((participantId, index) => {
      const user = usersById.get(String(participantId));
      return normalizeEmail(user?.email || currentParticipantAddresses[index] || "");
    })
    .filter(Boolean);
  const nextConversationKey =
    nextParticipantAddresses.length === 2
      ? buildConversationKey(nextParticipantAddresses[0], nextParticipantAddresses[1])
      : conversation.conversationKey;

  if (
    nextParticipantAddresses.length === 2 &&
    (
      !Array.isArray(conversation.participants) ||
      conversation.participants.length !== nextParticipantAddresses.length ||
      nextParticipantAddresses.some(
        (email, index) => normalizeEmail(conversation.participants?.[index]) !== email,
      )
    )
  ) {
    conversation.participants = nextParticipantAddresses;
    didChange = true;
  }

  if (nextParticipantAddresses.length === 2 && nextConversationKey && conversation.conversationKey !== nextConversationKey) {
    conversation.conversationKey = nextConversationKey;
    didChange = true;
  }

  return didChange;
};

const syncConversationParticipantMetadata = (conversation, participants = []) => {
  if (participants.length !== 2) {
    return false;
  }

  const usersById = new Map(participants.map((participant) => [String(participant._id), participant]));
  return normalizeConversationParticipantCollections(conversation, usersById);
};

const syncConversationMetadataFromUserMap = (conversation, usersById) => {
  return normalizeConversationParticipantCollections(conversation, usersById);
};

const findConversationByParticipants = async (leftUser, rightUser) => {
  const preferredConversationKey = buildPreferredConversationKey(leftUser, rightUser);
  const emailConversation = await Conversation.findOne({
    conversationKey: preferredConversationKey,
  });

  if (emailConversation) {
    return emailConversation;
  }

  return Conversation.findOne({
    participants: {
      $all: [leftUser._id, rightUser._id],
      $size: 2,
    },
  });
};

const getVisibleSessionItems = (conversation, userId, query = {}) => {
  const limit = clampLimit(query.sessionLimit, DEFAULT_SESSION_LIMIT);
  const sessions = sortSessionsDesc(
    conversation.sessions.filter((session) => {
      const visibility = getSessionVisibility(session, userId);
      return visibility ? !visibility.isDeleted : true;
    }),
  );

  let cursorIndex = 0;
  if (query.sessionCursor) {
    cursorIndex = sessions.findIndex((session) => idsEqual(session._id, query.sessionCursor));
    if (cursorIndex === -1) {
      throw new Error("Invalid session cursor.");
    }
    cursorIndex += 1;
  }

  const pageItems = sessions.slice(cursorIndex, cursorIndex + limit);
  const nextCursorSource = sessions[cursorIndex + limit];

  return {
    items: pageItems,
    nextCursor: nextCursorSource ? nextCursorSource._id.toString() : null,
  };
};

const isMessageVisibleForUser = (conversation, message, userId, clearedAt = null) => {
  const visibility = getMessageVisibility(message, userId);
  const session = getSessionSubdoc(conversation, message.sessionId);
  const sessionVisibility = session ? getSessionVisibility(session, userId) : null;

  if (!visibility || visibility.isActive === false || visibility.deletedForSelfAt) {
    return false;
  }

  if (sessionVisibility?.isDeleted) {
    return false;
  }

  if (clearedAt && new Date(message.createdAt).getTime() <= new Date(clearedAt).getTime()) {
    return false;
  }

  return true;
};

const getVisibleMessagesForUser = (conversation, userId, query = {}, clearedAtOverride = undefined) => {
  const participantState = getParticipantState(conversation, userId);
  const clearedAt =
    clearedAtOverride === undefined ? participantState?.clearedAt || null : clearedAtOverride;
  const limit = clampLimit(query.messageLimit, DEFAULT_MESSAGE_LIMIT);

  let messages = sortMessagesAsc(
    conversation.messages.filter((message) => {
      if (query.sessionId && !idsEqual(message.sessionId, query.sessionId)) {
        return false;
      }

      return isMessageVisibleForUser(conversation, message, userId, clearedAt);
    }),
  );

  if (query.messageCursor) {
    const cursorIndex = messages.findIndex((message) => idsEqual(message._id, query.messageCursor));
    if (cursorIndex === -1) {
      throw new Error("Invalid message cursor.");
    }

    messages = messages.slice(0, cursorIndex);
  }

  const desc = [...messages].reverse();
  const pageItems = desc.slice(0, limit);
  const nextCursorSource = desc[limit];

  return {
    items: pageItems.reverse(),
    nextCursor: nextCursorSource ? nextCursorSource._id.toString() : null,
  };
};

const findLatestVisibleMessage = (conversation, userId, clearedAtOverride = undefined) => {
  const visible = getVisibleMessagesForUser(
    conversation,
    userId,
    { messageLimit: MAX_LIMIT * 1000 },
    clearedAtOverride,
  ).items;

  return visible.length > 0 ? visible[visible.length - 1] : null;
};

const toSessionResponse = (conversation, session) => ({
  id: session._id.toString(),
  conversationId: conversation._id.toString(),
  createdBy: session.createdBy.toString(),
  title: session.title,
  messageCount: session.messageCount,
  lastMessageAt: session.lastMessageAt,
  lastMessageId: session.lastMessageId ? session.lastMessageId.toString() : null,
  createdAt: session.createdAt,
  updatedAt: session.updatedAt,
});

const getConversationParticipantEmailMap = (conversation) => {
  const participantUserIds = getConversationParticipantUserIds(conversation);
  const participantAddresses = getConversationParticipantAddresses(conversation);
  const emailMap = new Map();

  participantUserIds.forEach((participantId, index) => {
    const normalizedEmail = normalizeEmail(participantAddresses[index] || "");
    if (normalizedEmail) {
      emailMap.set(String(participantId), normalizedEmail);
    }
  });

  return emailMap;
};

const toMessageResponse = (message, currentUserId, conversation = null) => {
  const selfVisibility = getMessageVisibility(message, currentUserId);
  const participantEmailMap = conversation
    ? getConversationParticipantEmailMap(conversation)
    : new Map();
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
  const isGloballyDeleted = !message.isActive || Boolean(message.deletedForEveryoneAt);
  const normalizedSharedContent =
    isGloballyDeleted || !message.sharedContent
      ? null
      : {
          contentType:
            message.sharedContent.contentType === "profile"
              ? "profile"
              : message.sharedContent.contentType === "reel"
              ? "reel"
              : "post",
          postId: message.sharedContent.postId
            ? String(message.sharedContent.postId)
            : "",
          userId: message.sharedContent.userId
            ? String(message.sharedContent.userId)
            : "",
          contentId: message.sharedContent.postId
            ? String(message.sharedContent.postId)
            : message.sharedContent.userId
            ? String(message.sharedContent.userId)
            : "",
          thumbnailUrl: message.sharedContent.thumbnailUrl || "",
          mediaUrl: message.sharedContent.mediaUrl || "",
          caption: message.sharedContent.caption || "",
          authorName: message.sharedContent.authorName || "",
          authorAvatar: message.sharedContent.authorAvatar || "",
          authorId: message.sharedContent.authorId || "",
          username: message.sharedContent.username || "",
          name: message.sharedContent.name || "",
          profilePhoto: message.sharedContent.profilePhoto || "",
          bio: message.sharedContent.bio || "",
          postUrl:
            message.sharedContent.postUrl ||
            (message.sharedContent.contentType === "profile"
              ? `/profile/${String(message.sharedContent.userId || message.sharedContent.authorId || "")}`
              : `/posts/${String(message.sharedContent.postId || "")}`),
          deepLink:
            message.sharedContent.deepLink ||
            (message.sharedContent.contentType === "profile"
              ? `socialapp://profile/${String(message.sharedContent.userId || message.sharedContent.authorId || "")}`
              : `socialapp://post/${String(message.sharedContent.postId || "")}`),
        };

  return {
    id: message._id.toString(),
    conversationId: conversation?._id?.toString() || "",
    sessionId: message.sessionId.toString(),
    senderId: message.senderId.toString(),
    senderEmail: participantEmailMap.get(String(message.senderId)) || "",
    type: message.type,
    text: isGloballyDeleted ? "" : message.text,
    attachments: isGloballyDeleted ? [] : message.attachments,
    sharedContent: normalizedSharedContent,
    isActive: selfVisibility?.isActive ?? true,
    editedAt: message.editedAt,
    deletedForEveryoneAt: message.deletedForEveryoneAt,
    deletedForEveryoneBy: message.deletedForEveryoneBy
      ? message.deletedForEveryoneBy.toString()
      : null,
    deletedForSelfAt: selfVisibility?.deletedForSelfAt || null,
    deliveryStatus: seenAt ? "seen" : deliveredAt ? "received" : "sent",
    deliveredAt,
    seenAt,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };
};

const toParticipantSummaryFromFallback = (user, email, fallbackId) => ({
  id: user?._id?.toString() || String(fallbackId || ""),
  firebaseUid: user?.firebaseUid || "",
  email: normalizeEmail(user?.email || email),
  displayName: user?.displayName || email || "User",
  photoURL: getPreferredPhotoUrl(user),
});

const toConversationSummary = (
  conversation,
  currentUserId,
  usersById,
  visibleLastMessage = null,
  messagingBlockState = null,
) => {
  const state = getParticipantState(conversation, currentUserId);
  const participantUserIds = getConversationParticipantUserIds(conversation);
  const participantAddresses = getConversationParticipantAddresses(conversation);
  const participantEmailMap = getConversationParticipantEmailMap(conversation);
  const otherParticipantId = participantUserIds.find(
    (participantId) => !idsEqual(participantId, currentUserId),
  );
  const otherParticipantIndex = participantUserIds.findIndex((participantId) =>
    idsEqual(participantId, otherParticipantId),
  );
  const otherParticipant = usersById.get(String(otherParticipantId));
  const otherParticipantState = otherParticipantId
    ? getParticipantState(conversation, otherParticipantId)
    : null;

  return {
    id: conversation._id.toString(),
    conversationKey: conversation.conversationKey,
    participants: participantUserIds.map((participantId, index) => {
      const user = usersById.get(String(participantId));
      return toParticipantSummaryFromFallback(
        user,
        participantAddresses[index] || "",
        participantId,
      );
    }),
    otherParticipant: toParticipantSummaryFromFallback(
      otherParticipant,
      otherParticipantIndex >= 0 ? participantAddresses[otherParticipantIndex] || "" : "",
      otherParticipantId,
    ),
    lastMessage: visibleLastMessage
      ? {
          messageId: String(visibleLastMessage._id),
          sessionId: String(visibleLastMessage.sessionId),
          senderId: String(visibleLastMessage.senderId),
          senderEmail: participantEmailMap.get(String(visibleLastMessage.senderId)) || "",
          type: visibleLastMessage.type,
          textPreview: buildMessagePreview(visibleLastMessage),
          createdAt: visibleLastMessage.createdAt,
        }
      : null,
    unreadCount: state?.unreadCount || 0,
    isVisible: state?.isVisible ?? true,
    clearedAt: state?.clearedAt || null,
    isPinned: state?.isPinned ?? false,
    isMutedMessages: state?.isMutedMessages ?? false,
    isMutedCalls: state?.isMutedCalls ?? false,
    isPending: false,
    messagingBlocked: Boolean(messagingBlockState?.messagingBlocked),
    messagingBlockedReason: messagingBlockState?.messagingBlockedReason || null,
    participantUserId: otherParticipantId ? String(otherParticipantId) : null,
    otherParticipantLastReadAt: otherParticipantState?.lastReadMessageAt || null,
    otherParticipantLastDeliveredAt: otherParticipantState?.lastDeliveredMessageAt || null,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };
};

const createPendingConversationSummary = (currentUser, otherUser, conversation = null) => {
  const now = new Date();
  const conversationKey = conversation?.conversationKey || buildPreferredConversationKey(currentUser, otherUser);

  return {
    id: conversation?._id?.toString() || "",
    conversationKey,
    participants: [toUserSummary(currentUser), toUserSummary(otherUser)],
    otherParticipant: toUserSummary(otherUser),
    lastMessage: null,
    unreadCount: 0,
    isVisible: true,
    clearedAt: null,
    isPinned: false,
    isMutedMessages: false,
    isMutedCalls: false,
    isPending: !conversation?._id,
    messagingBlocked: false,
    messagingBlockedReason: null,
    participantUserId: otherUser._id.toString(),
    otherParticipantLastReadAt: null,
    otherParticipantLastDeliveredAt: null,
    createdAt: conversation?.createdAt || now,
    updatedAt: conversation?.updatedAt || now,
  };
};

const createConversationSkeleton = (participants, conversationKey) => ({
  conversationKey,
  participants: participants.map((participant) => normalizeEmail(participant.email)).filter(Boolean),
  participantStates: participants.map((participant) => ({
    userId: new Types.ObjectId(participant._id),
    isVisible: true,
    clearedAt: null,
    unreadCount: 0,
    lastReadMessageAt: null,
    lastDeliveredMessageAt: null,
    isPinned: false,
    isMutedMessages: false,
    isMutedCalls: false,
  })),
  sessions: [],
  messages: [],
});

const ensureConversation = async (currentUser, otherUser) => {
  if (idsEqual(currentUser._id, otherUser._id)) {
    throw new Error("You cannot create a conversation with yourself.");
  }

  await assertMessagingAllowedBetweenUsers(currentUser, otherUser);

  let conversation = await findConversationByParticipants(currentUser, otherUser);

  if (!conversation) {
    try {
      conversation = await Conversation.create(
        createConversationSkeleton(
          [currentUser, otherUser].sort((left, right) =>
            String(left._id).localeCompare(String(right._id)),
          ),
          buildPreferredConversationKey(currentUser, otherUser),
        ),
      );
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      conversation = await findConversationByParticipants(currentUser, otherUser);
    }
  }

  if (!conversation) {
    throw new Error("Unable to create conversation.");
  }

  const didSyncMetadata = syncConversationParticipantMetadata(conversation, [currentUser, otherUser]);
  restoreParticipantState(conversation, currentUser._id);

  if (didSyncMetadata || conversation.isModified()) {
    await conversation.save();
  }

  return conversation;
};

const resolveOtherUser = async (otherUserId) => {
  const rawValue = typeof otherUserId === "string" ? otherUserId.trim() : String(otherUserId || "");

  if (!rawValue) {
    throw new Error("participant user id is required.");
  }

  const normalizedEmail = normalizeEmail(rawValue);
  const lookupQuery = Types.ObjectId.isValid(rawValue)
    ? { _id: new Types.ObjectId(rawValue) }
    : normalizedEmail && normalizedEmail.includes("@")
    ? { email: normalizedEmail }
    : { firebaseUid: rawValue };
  const user = await User.findOne(lookupQuery);

  if (!user) {
    throw new Error("Target user not found.");
  }

  return user;
};

const getConversationDocumentForUser = async (currentUser, conversationId) => {
  const conversation = await Conversation.findById(ensureObjectId(conversationId, "conversation id"));

  if (!conversation) {
    throw new Error("Conversation not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);

  const usersById = await loadParticipantUsers(getConversationParticipantUserIds(conversation));
  if (normalizeConversationParticipantCollections(conversation, usersById)) {
    await conversation.save();
  }

  return conversation;
};

const createSessionDocument = (conversation, currentUserId, title = "") => {
  const sessionId = new Types.ObjectId();

  conversation.sessions.push({
    _id: sessionId,
    createdBy: currentUserId,
    title: typeof title === "string" ? title.trim() : "",
    visibility: getConversationParticipantUserIds(conversation).map((participantId) => ({
      userId: participantId,
      isDeleted: false,
      deletedAt: null,
    })),
    lastMessageAt: null,
    lastMessageId: null,
    messageCount: 0,
  });

  return getSessionSubdoc(conversation, sessionId);
};

const getActiveSessionForConversation = (conversation, currentUserId) => {
  const sessions = getVisibleSessionItems(conversation, currentUserId, {
    sessionLimit: MAX_LIMIT * 1000,
  }).items;

  return sessions[0] || null;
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

const refreshConversationLastMessage = (conversation) => {
  const visibleCandidates = sortMessagesDesc(
    conversation.messages.filter((message) => message.isActive !== false),
  );
  const latest = visibleCandidates[0] || null;

  if (!latest) {
    conversation.lastMessage = {
      messageId: null,
      sessionId: null,
      senderId: null,
      type: "",
      textPreview: "",
      createdAt: null,
    };
    return;
  }

  conversation.lastMessage = {
    messageId: latest._id,
    sessionId: latest.sessionId,
    senderId: latest.senderId,
    type: latest.type,
    textPreview: buildMessagePreview(latest),
    createdAt: latest.createdAt,
  };
};

const buildNormalizedAttachments = (attachments) =>
  Array.isArray(attachments)
    ? attachments
        .filter((attachment) => attachment && typeof attachment === "object")
        .map((attachment) => ({
          kind:
            attachment.kind === "video" || attachment.kind === "file"
              ? attachment.kind
              : "image",
          url: typeof attachment.url === "string" ? attachment.url.trim() : "",
          thumbnailUrl:
            typeof attachment.thumbnailUrl === "string" ? attachment.thumbnailUrl.trim() : "",
          mimeType: typeof attachment.mimeType === "string" ? attachment.mimeType.trim() : "",
          fileName: typeof attachment.fileName === "string" ? attachment.fileName.trim() : "",
          size: Number(attachment.size || 0),
          width: attachment.width ? Number(attachment.width) : null,
          height: attachment.height ? Number(attachment.height) : null,
          duration: attachment.duration ? Number(attachment.duration) : null,
          publicId: typeof attachment.publicId === "string" ? attachment.publicId.trim() : "",
          resourceType:
            typeof attachment.resourceType === "string"
              ? attachment.resourceType.trim()
              : "image",
        }))
        .filter((attachment) => attachment.url)
    : [];

const loadChatNotificationRecipients = async (participantIds, senderId, conversationId = null) => {
  const recipients = participantIds.filter((participantId) => !idsEqual(participantId, senderId));
  let mutedRecipientIds = new Set();

  if (conversationId) {
    const conversation = await Conversation.findById(conversationId).select("participantStates");

    if (conversation?.participantStates?.length) {
      mutedRecipientIds = new Set(
        conversation.participantStates
          .filter(
            (state) =>
              recipients.some((participantId) => idsEqual(participantId, state.userId)) &&
              state.isMutedMessages,
          )
          .map((state) => String(state.userId)),
      );
    }
  }

  const settings = await UserSettings.find({
    userId: { $in: recipients.filter((participantId) => !mutedRecipientIds.has(String(participantId))) },
  }).select("userId notifications.messages");
  const disabledUserIds = new Set(
    settings
      .filter((setting) => setting.notifications?.messages === false)
      .map((setting) => String(setting.userId)),
  );

  return recipients.filter(
    (participantId) =>
      !mutedRecipientIds.has(String(participantId)) &&
      !disabledUserIds.has(String(participantId)),
  );
};

export const sendChatPushNotifications = async (
  conversation,
  senderUser,
  message,
  options = {},
) => {
  const explicitRecipients = Array.isArray(options.recipientIds)
    ? options.recipientIds.filter(Boolean)
    : null;
  const recipients = explicitRecipients
    ? await loadChatNotificationRecipients(
        explicitRecipients,
        senderUser._id,
        conversation?._id || null,
      )
    : await loadChatNotificationRecipients(
        getConversationParticipantUserIds(conversation),
        senderUser._id,
        conversation?._id || null,
      );
  const preview = buildMessagePreview(message) || "New message";

  await Promise.all(
    recipients.map(async (recipientId) => {
      const result = await sendPushToUser({
        userId: recipientId,
        title: senderUser.displayName || senderUser.email || "New message",
        body: preview,
        data: {
          type: "chat_message",
          conversationId: conversation._id.toString(),
          senderId: senderUser._id.toString(),
          senderEmail: normalizeEmail(senderUser.email),
        },
      });

      if (!result.success && result.reason !== "firebase_not_configured") {
        console.warn("Push notification failed (chat):", result.message || result.reason);
      }
    }),
  );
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

  const conversations = await Conversation.find({
    participantStates: {
      $elemMatch: {
        userId: currentUser._id,
      },
    },
  }).select("_id participants participantStates updatedAt");
  const conversationMap = new Map();

  conversations.forEach((conversation) => {
    const otherParticipantId = getConversationParticipantUserIds(conversation).find(
      (participantId) => !idsEqual(participantId, currentUser._id),
    );

    if (!otherParticipantId) {
      return;
    }

    const key = String(otherParticipantId);
    const existing = conversationMap.get(key);

    if (
      !existing ||
      new Date(conversation.updatedAt).getTime() > new Date(existing.updatedAt).getTime()
    ) {
      conversationMap.set(key, conversation);
    }
  });

  return users.map((user) =>
    toDirectoryUserSummary(
      user,
      conversationMap.get(user._id.toString()) || null,
    ),
  );
};

const resolveConversationForMessage = async (currentUser, conversationId, payload = {}) => {
  if (conversationId) {
    return getConversationDocumentForUser(currentUser, conversationId);
  }

  const participantUserId =
    typeof payload.participantUserId === "string" ? payload.participantUserId.trim() : "";

  if (!participantUserId) {
    throw new Error("Conversation id or participant user id is required.");
  }

  const otherUser = await resolveOtherUser(participantUserId);
  return ensureConversation(currentUser, otherUser);
};

const resolveOtherParticipantUser = (conversation, currentUserId, usersById) => {
  const participantUserIds = getConversationParticipantUserIds(conversation);
  const otherParticipantId = participantUserIds.find(
    (participantId) => !idsEqual(participantId, currentUserId),
  );

  if (!otherParticipantId) {
    return null;
  }

  return usersById.get(String(otherParticipantId)) || null;
};

const resolveConversationMessagingBlockState = async (
  conversation,
  currentUser,
  usersById,
  settingsByUserId = null,
) => {
  const resolvedCurrentUser =
    usersById.get(normalizeComparableValue(currentUser?._id)) || currentUser;
  const otherUser = resolveOtherParticipantUser(
    conversation,
    resolvedCurrentUser._id,
    usersById,
  );

  if (!otherUser) {
    return {
      messagingBlocked: false,
      messagingBlockedReason: null,
    };
  }

  return resolveMessagingBlockState(
    resolvedCurrentUser,
    otherUser,
    settingsByUserId,
  );
};

export const getConversationSummaryForUser = async (currentUser, conversationId) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const usersById = await loadParticipantUsers(getConversationParticipantUserIds(conversation));
  const didSyncMetadata = syncConversationMetadataFromUserMap(conversation, usersById);

  if (didSyncMetadata) {
    await conversation.save();
  }

  const visibleLastMessage = findLatestVisibleMessage(conversation, currentUser._id);
  const messagingBlockState = await resolveConversationMessagingBlockState(
    conversation,
    currentUser,
    usersById,
  );

  return toConversationSummary(
    conversation,
    currentUser._id,
    usersById,
    visibleLastMessage,
    messagingBlockState,
  );
};

export const startConversation = async (currentUser, participantUserId) => {
  const otherUser = await resolveOtherUser(participantUserId);
  const conversation = await ensureConversation(currentUser, otherUser);

  const didSyncMetadata = syncConversationParticipantMetadata(conversation, [currentUser, otherUser]);
  restoreParticipantState(conversation, currentUser._id);

  if (didSyncMetadata || conversation.isModified()) {
    await conversation.save();
  }

  const usersById = await loadParticipantUsers(getConversationParticipantUserIds(conversation));
  const visibleLastMessage = findLatestVisibleMessage(conversation, currentUser._id);
  const messagingBlockState = await resolveMessagingBlockState(currentUser, otherUser);

  return toConversationSummary(
    conversation,
    currentUser._id,
    usersById,
    visibleLastMessage,
    messagingBlockState,
  );
};

export const listConversations = async (currentUser, query = {}) => {
  const limit = clampLimit(query.limit, DEFAULT_CONVERSATION_LIMIT);
  const allVisible = await Conversation.find({
    "messages.0": { $exists: true },
    participantStates: {
      $elemMatch: {
        userId: currentUser._id,
        isVisible: true,
      },
    },
  }).sort({ updatedAt: -1, _id: -1 });

  let cursorIndex = 0;
  if (query.cursor) {
    cursorIndex = allVisible.findIndex((conversation) => idsEqual(conversation._id, query.cursor));
    if (cursorIndex === -1) {
      throw new Error("Invalid conversation cursor.");
    }
    cursorIndex += 1;
  }

  const pageItems = allVisible.slice(cursorIndex, cursorIndex + limit);
  const nextCursorSource = allVisible[cursorIndex + limit];
  const participantIds = [
    ...new Set(
      pageItems.flatMap((conversation) => getConversationParticipantUserIds(conversation)),
    ),
  ];
  const usersById = await loadParticipantUsers(participantIds);
  const messagingSettingsByUserId = await loadMessagingBlockSettingsByUserId(participantIds);
  await Promise.all(
    pageItems.map(async (conversation) => {
      if (syncConversationMetadataFromUserMap(conversation, usersById)) {
        await conversation.save();
      }
    }),
  );

  return {
    items: await Promise.all(
      pageItems.map(async (conversation) => {
        const messagingBlockState = await resolveConversationMessagingBlockState(
          conversation,
          currentUser,
          usersById,
          messagingSettingsByUserId,
        );

        return toConversationSummary(
          conversation,
          currentUser._id,
          usersById,
          findLatestVisibleMessage(conversation, currentUser._id),
          messagingBlockState,
        );
      }),
    ),
    nextCursor: nextCursorSource ? nextCursorSource._id.toString() : null,
  };
};

export const listSessionsForConversation = async (currentUser, conversationOrId, query = {}) => {
  const conversation = isConversationDocument(conversationOrId)
    ? conversationOrId
    : await getConversationDocumentForUser(currentUser, conversationOrId);

  const result = getVisibleSessionItems(conversation, currentUser._id, query);

  return {
    items: result.items.map((session) => toSessionResponse(conversation, session)),
    nextCursor: result.nextCursor,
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
    : await getConversationDocumentForUser(currentUser, conversationOrId);

  const result = getVisibleMessagesForUser(
    conversation,
    currentUser._id,
    query,
    clearedAtOverride,
  );

  return {
    items: result.items.map((message) => toMessageResponse(message, currentUser._id, conversation)),
    nextCursor: result.nextCursor,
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

  const [usersById, sessionsResult, messagesResult] = await Promise.all([
    loadParticipantUsers(getConversationParticipantUserIds(conversation)),
    listSessionsForConversation(currentUser, conversation, query),
    listMessagesForConversation(currentUser, conversation, query, clearedAt),
  ]);

  if (syncConversationMetadataFromUserMap(conversation, usersById)) {
    await conversation.save();
  }

  const visibleLastMessage = findLatestVisibleMessage(conversation, currentUser._id, clearedAt);
  const messagingBlockState = await resolveConversationMessagingBlockState(
    conversation,
    currentUser,
    usersById,
  );

  return {
    conversation: toConversationSummary(
      conversation,
      currentUser._id,
      usersById,
      visibleLastMessage,
      messagingBlockState,
    ),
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

  const usersById = await loadParticipantUsers(getConversationParticipantUserIds(conversation));
  const visibleLastMessage = findLatestVisibleMessage(conversation, currentUser._id);
  const messagingBlockState = await resolveConversationMessagingBlockState(
    conversation,
    currentUser,
    usersById,
  );

  return {
    conversation,
    summary: toConversationSummary(
      conversation,
      currentUser._id,
      usersById,
      visibleLastMessage,
      messagingBlockState,
    ),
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
  const didUpdate = updateParticipantDeliveryState(conversation, currentUser._id, deliveredAt);

  if (didUpdate) {
    await conversation.save();
  }

  const usersById = await loadParticipantUsers(getConversationParticipantUserIds(conversation));
  const visibleLastMessage = findLatestVisibleMessage(conversation, currentUser._id);
  const messagingBlockState = await resolveConversationMessagingBlockState(
    conversation,
    currentUser,
    usersById,
  );

  return {
    conversation,
    summary: toConversationSummary(
      conversation,
      currentUser._id,
      usersById,
      visibleLastMessage,
      messagingBlockState,
    ),
    updated: didUpdate,
    lastDeliveredAt:
      getParticipantState(conversation, currentUser._id)?.lastDeliveredMessageAt || null,
  };
};

export const createSession = async (currentUser, conversationId, payload = {}) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const session = createSessionDocument(conversation, currentUser._id, payload.title);
  await conversation.save();
  return toSessionResponse(conversation, session);
};

export const sendMessage = async (currentUser, conversationId, payload = {}) => {
  const text = normalizeMessageText(payload.text);
  const attachments = buildNormalizedAttachments(payload.attachments);
  const isEmojiMessage =
    payload.type === "emoji" ||
    (typeof payload.text === "string" &&
      text &&
      !attachments.length &&
      /^\p{Emoji_Presentation}|\p{Extended_Pictographic}/u.test(
        text.replace(/\s+/g, ""),
      ));
  const type = payload.type === "shared_content" && payload.sharedContent
    ? "shared_content"
    : attachments.length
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

  if (!text && attachments.length === 0 && !payload.sharedContent) {
    throw new Error("Message text or attachments are required.");
  }

  const conversation = await resolveConversationForMessage(
    currentUser,
    conversationId,
    payload,
  );
  const participantUserIds = getConversationParticipantUserIds(conversation);
  const otherParticipantId = participantUserIds.find(
    (participantId) => !idsEqual(participantId, currentUser._id),
  );

  if (!otherParticipantId) {
    throw new Error("Unable to resolve conversation participant.");
  }

  const otherUser = await User.findById(otherParticipantId);
  if (!otherUser) {
    throw new Error("Target user not found.");
  }

  await assertMessagingAllowedBetweenUsers(currentUser, otherUser);

  let session = null;

  if (payload.sessionId) {
    session = getSessionSubdoc(conversation, ensureObjectId(payload.sessionId, "session id"));

    if (!session) {
      throw new Error("Session not found for this conversation.");
    }
  } else {
    session = getActiveSessionForConversation(conversation, currentUser._id);
  }

  if (!session) {
    session = createSessionDocument(conversation, currentUser._id, payload.sessionTitle);
  }

  restoreSessionVisibilityForAll(session, getConversationParticipantUserIds(conversation));

  const messageId = new Types.ObjectId();
  const sharedContent =
    payload.sharedContent && typeof payload.sharedContent === "object"
      ? payload.sharedContent.contentType === "profile"
        ? {
            contentType: "profile",
            userId: ensureObjectId(
              payload.sharedContent.userId || payload.sharedContent.authorId,
              "shared content user id",
            ),
            thumbnailUrl:
              typeof payload.sharedContent.thumbnailUrl === "string"
                ? payload.sharedContent.thumbnailUrl.trim()
                : "",
            mediaUrl:
              typeof payload.sharedContent.mediaUrl === "string"
                ? payload.sharedContent.mediaUrl.trim()
                : "",
            caption:
              typeof payload.sharedContent.caption === "string"
                ? payload.sharedContent.caption.slice(0, 200).trim()
                : "",
            authorName:
              typeof payload.sharedContent.authorName === "string"
                ? payload.sharedContent.authorName.trim()
                : "",
            authorAvatar:
              typeof payload.sharedContent.authorAvatar === "string"
                ? payload.sharedContent.authorAvatar.trim()
                : "",
            authorId:
              typeof payload.sharedContent.authorId === "string"
                ? payload.sharedContent.authorId.trim()
                : "",
            username:
              typeof payload.sharedContent.username === "string"
                ? payload.sharedContent.username.trim()
                : "",
            name:
              typeof payload.sharedContent.name === "string"
                ? payload.sharedContent.name.trim()
                : "",
            profilePhoto:
              typeof payload.sharedContent.profilePhoto === "string"
                ? payload.sharedContent.profilePhoto.trim()
                : "",
            bio:
              typeof payload.sharedContent.bio === "string"
                ? payload.sharedContent.bio.slice(0, 200).trim()
                : "",
            postUrl:
              typeof payload.sharedContent.postUrl === "string"
                ? payload.sharedContent.postUrl.trim()
                : "",
            deepLink:
              typeof payload.sharedContent.deepLink === "string"
                ? payload.sharedContent.deepLink.trim()
                : "",
          }
        : {
            contentType:
              payload.sharedContent.contentType === "reel" ? "reel" : "post",
            postId: ensureObjectId(
              payload.sharedContent.postId,
              "shared content post id",
            ),
            thumbnailUrl:
              typeof payload.sharedContent.thumbnailUrl === "string"
                ? payload.sharedContent.thumbnailUrl.trim()
                : "",
            mediaUrl:
              typeof payload.sharedContent.mediaUrl === "string"
                ? payload.sharedContent.mediaUrl.trim()
                : "",
            caption:
              typeof payload.sharedContent.caption === "string"
                ? payload.sharedContent.caption.slice(0, 200).trim()
                : "",
            authorName:
              typeof payload.sharedContent.authorName === "string"
                ? payload.sharedContent.authorName.trim()
                : "",
            authorAvatar:
              typeof payload.sharedContent.authorAvatar === "string"
                ? payload.sharedContent.authorAvatar.trim()
                : "",
            authorId:
              typeof payload.sharedContent.authorId === "string"
                ? payload.sharedContent.authorId.trim()
                : "",
            postUrl:
              typeof payload.sharedContent.postUrl === "string"
                ? payload.sharedContent.postUrl.trim()
                : "",
            deepLink:
              typeof payload.sharedContent.deepLink === "string"
                ? payload.sharedContent.deepLink.trim()
                : "",
          }
      : null;

  conversation.messages.push({
    _id: messageId,
    sessionId: session._id,
    senderId: currentUser._id,
    type,
    text,
    normalizedText: text.toLowerCase(),
    attachments,
    sharedContent,
    isActive: true,
    visibility: getConversationParticipantUserIds(conversation).map((participantId) => ({
      userId: participantId,
      isActive: true,
      deletedForSelfAt: null,
    })),
  });

  const message = getMessageSubdoc(conversation, messageId);
  session.lastMessageAt = message.createdAt;
  session.lastMessageId = message._id;
  session.messageCount += 1;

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

  refreshConversationLastMessage(conversation);
  await conversation.save();

  return {
    session: toSessionResponse(conversation, session),
    message: toMessageResponse(message, currentUser._id, conversation),
  };
};

export const editMessage = async (currentUser, messageId, payload = {}) => {
  const conversation = await Conversation.findOne({ "messages._id": ensureObjectId(messageId, "message id") });

  if (!conversation) {
    throw new Error("Message not found.");
  }

  const message = getMessageSubdoc(conversation, messageId);

  if (!message || !message.isActive) {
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

  if (idsEqual(conversation.lastMessage?.messageId, message._id)) {
    conversation.lastMessage.textPreview = buildMessagePreview(message);
  }

  await conversation.save();
  return toMessageResponse(message, currentUser._id, conversation);
};

const applyDeleteForSelf = (message, userId) => {
  let visibility = getMessageVisibility(message, userId);

  if (!visibility) {
    message.visibility.push({
      userId,
      isActive: false,
      deletedForSelfAt: new Date(),
    });
    visibility = getMessageVisibility(message, userId);
  } else {
    visibility.isActive = false;
    visibility.deletedForSelfAt = new Date();
  }

  return visibility.deletedForSelfAt;
};

const hideAllConversationMessagesForSelf = (conversation, userId, deletedAt = new Date()) => {
  conversation.messages.forEach((message) => {
    let visibility = getMessageVisibility(message, userId);

    if (!visibility) {
      message.visibility.push({
        userId,
        isActive: false,
        deletedForSelfAt: deletedAt,
      });
      return;
    }

    visibility.isActive = false;
    visibility.deletedForSelfAt = deletedAt;
  });
};

const applyDeleteForEveryone = (message, currentUserId) => {
  message.isActive = false;
  message.deletedForEveryoneAt = new Date();
  message.deletedForEveryoneBy = currentUserId;
  message.text = "";
  message.normalizedText = "";
  message.attachments = [];
};

export const deleteMessages = async (currentUser, conversationId, payload = {}) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const rawIds = Array.isArray(payload.messageIds) ? payload.messageIds : [];

  if (rawIds.length === 0) {
    throw new Error("At least one message id is required.");
  }

  const uniqueIds = [...new Set(rawIds.map((value) => String(ensureObjectId(value, "message id"))))];
  const selectedMessages = uniqueIds
    .map((messageId) => getMessageSubdoc(conversation, messageId))
    .filter(Boolean);

  if (selectedMessages.length !== uniqueIds.length) {
    throw new Error("One or more selected messages were not found.");
  }

  const scope = payload.scope === "everyone" ? "everyone" : "self";

  if (scope === "everyone" && selectedMessages.some((message) => !idsEqual(message.senderId, currentUser._id))) {
    throw new Error(
      "Delete for everyone is only available when all selected messages were sent by you.",
    );
  }

  const touchedMessages = [];

  selectedMessages.forEach((message) => {
    if (scope === "everyone") {
      applyDeleteForEveryone(message, currentUser._id);
    } else {
      applyDeleteForSelf(message, currentUser._id);
    }

    touchedMessages.push(toMessageResponse(message, currentUser._id, conversation));
  });

  refreshConversationLastMessage(conversation);
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    scope,
    messageIds: touchedMessages.map((message) => message.id),
    messages: touchedMessages,
  };
};

export const deleteMessageForSelf = async (currentUser, messageId) => {
  const conversation = await Conversation.findOne({ "messages._id": ensureObjectId(messageId, "message id") });

  if (!conversation) {
    throw new Error("Message not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);
  const message = getMessageSubdoc(conversation, messageId);
  const deletedForSelfAt = applyDeleteForSelf(message, currentUser._id);
  refreshConversationLastMessage(conversation);
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    messageId: message._id.toString(),
    deletedForSelfAt,
  };
};

export const deleteMessageForEveryone = async (currentUser, messageId) => {
  const conversation = await Conversation.findOne({ "messages._id": ensureObjectId(messageId, "message id") });

  if (!conversation) {
    throw new Error("Message not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);
  const message = getMessageSubdoc(conversation, messageId);

  if (!idsEqual(message.senderId, currentUser._id)) {
    throw new Error("Only the sender can delete this message for everyone.");
  }

  applyDeleteForEveryone(message, currentUser._id);
  refreshConversationLastMessage(conversation);
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    messageId: message._id.toString(),
    deletedForEveryoneAt: message.deletedForEveryoneAt,
  };
};

export const deleteSessionForSelf = async (currentUser, sessionId) => {
  const conversation = await Conversation.findOne({ "sessions._id": ensureObjectId(sessionId, "session id") });

  if (!conversation) {
    throw new Error("Session not found.");
  }

  assertConversationParticipant(conversation, currentUser._id);
  const session = getSessionSubdoc(conversation, sessionId);
  let visibility = getSessionVisibility(session, currentUser._id);

  if (!visibility) {
    session.visibility.push({
      userId: currentUser._id,
      isDeleted: true,
      deletedAt: new Date(),
    });
    visibility = getSessionVisibility(session, currentUser._id);
  } else {
    visibility.isDeleted = true;
    visibility.deletedAt = new Date();
  }

  await conversation.save();

  return {
    sessionId: session._id.toString(),
    deletedAt: visibility.deletedAt,
  };
};

export const clearConversationForSelf = async (currentUser, conversationId) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const participantState = getParticipantState(conversation, currentUser._id);

  if (!participantState) {
    throw new Error("Conversation state not found for current user.");
  }

  const clearedAt = new Date();
  hideAllConversationMessagesForSelf(conversation, currentUser._id, clearedAt);
  participantState.isVisible = true;
  participantState.clearedAt = clearedAt;
  participantState.unreadCount = 0;
  participantState.lastReadMessageAt = clearedAt;
  participantState.lastDeliveredMessageAt = clearedAt;
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    clearedAt: participantState.clearedAt,
  };
};

export const deleteConversationForSelf = async (currentUser, conversationId) => {
  const conversation = await getConversationDocumentForUser(currentUser, conversationId);
  const participantState = getParticipantState(conversation, currentUser._id);

  if (!participantState) {
    throw new Error("Conversation state not found for current user.");
  }

  const deletedAt = new Date();
  hideAllConversationMessagesForSelf(conversation, currentUser._id, deletedAt);
  participantState.isVisible = false;
  participantState.clearedAt = deletedAt;
  participantState.unreadCount = 0;
  participantState.lastReadMessageAt = deletedAt;
  participantState.lastDeliveredMessageAt = deletedAt;
  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    deletedAt,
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

  if (type !== "messages") {
    throw new Error("Invalid mute type.");
  }

  participantState.isMutedMessages = !participantState.isMutedMessages;

  await conversation.save();

  return {
    conversationId: conversation._id.toString(),
    isMutedMessages: participantState.isMutedMessages,
  };
};
