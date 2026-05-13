import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import Conversation from "../models/chatmessaging/conversationModel.js";
import User from "../models/userModel.js";

const normalizeEmail = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const buildConversationKey = (leftValue, rightValue) =>
  [String(leftValue), String(rightValue)].sort().join(":");

const getParticipantUserIds = (conversation) => {
  const candidates = [
    Array.isArray(conversation?.participantStates)
      ? conversation.participantStates.map((state) => String(state.userId))
      : [],
    Array.isArray(conversation?.participants)
      ? conversation.participants
          .map((participant) => String(participant))
          .filter((participant) => mongoose.Types.ObjectId.isValid(participant))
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

const migrate = async () => {
  await connectDatabase();

  const conversations = await Conversation.find({});
  let migratedCount = 0;
  let skippedCount = 0;

  for (const conversation of conversations) {
    const participantUserIds = getParticipantUserIds(conversation);

    if (participantUserIds.length !== 2) {
      skippedCount += 1;
      continue;
    }

    const users = await User.find({
      _id: { $in: participantUserIds },
    });
    const usersById = new Map(users.map((user) => [String(user._id), user]));

    if (usersById.size !== 2) {
      skippedCount += 1;
      continue;
    }

    const participantAddresses = participantUserIds
      .map((participantUserId) => normalizeEmail(usersById.get(participantUserId)?.email))
      .filter(Boolean);

    if (participantAddresses.length !== 2) {
      skippedCount += 1;
      continue;
    }

    conversation.participants = participantAddresses;
    conversation.conversationKey = buildConversationKey(
      participantAddresses[0],
      participantAddresses[1],
    );

    await conversation.save();
    migratedCount += 1;
  }

  console.log(
    `Conversation participants migration complete. Updated ${migratedCount} conversations, skipped ${skippedCount}.`,
  );
  await mongoose.disconnect();
};

migrate().catch(async (error) => {
  console.error("Conversation participants migration failed:", error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
