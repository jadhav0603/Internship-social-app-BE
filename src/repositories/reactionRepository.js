import Like from "../models/reactionModel.js";
import { toObjectId } from "../utils/errors.js";

const USER_SELECT = "displayName email photoURL firebaseUid emailVerified";

const buildEmptySummary = () => ({
  total: 0,
  likedByCurrentUser: false,
});

export const findLike = ({ targetType, targetId, userId }) =>
  Like.findOne({ targetType, targetId, userId });

export const createLikeDocument = (payload) => Like.create(payload);

export const deleteLikeDocument = ({ targetType, targetId, userId }) =>
  Like.findOneAndDelete({ targetType, targetId, userId });

export const listLikesForTarget = ({ targetType, targetId, skip, limit }) =>
  Like.find({ targetType, targetId })
    .populate({
      path: "userId",
      select: USER_SELECT,
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

export const listLikeNamesForTarget = async ({ targetType, targetId, limit = 5 }) => {
  const likes = await Like.find({ targetType, targetId })
    .populate({
      path: "userId",
      select: USER_SELECT,
    })
    .sort({ createdAt: -1 })
    .limit(limit);

  return likes
    .map((like) => like.userId?.displayName || like.userId?.email || "")
    .filter(Boolean);
};

export const listLikedUsersForTarget = async ({ targetType, targetId, skip = 0, limit = 100 }) => {
  const likes = await Like.find({ targetType, targetId })
    .populate({
      path: "userId",
      select: USER_SELECT,
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  return likes
    .map((like) => like.userId)
    .filter(Boolean);
};

export const listLikedUserIdsForTarget = async ({ targetType, targetId }) => {
  const likedUserIds = await Like.distinct("userId", {
    targetType,
    targetId,
  });

  return likedUserIds.map((userId) => toObjectId(userId, "userId"));
};

export const countLikesForTarget = ({ targetType, targetId }) =>
  Like.countDocuments({ targetType, targetId });

export const buildLikeSummaryMap = async ({ targetType, targetIds, currentUserId = null }) => {
  if (!Array.isArray(targetIds) || targetIds.length === 0) {
    return {};
  }

  const normalizedTargetIds = targetIds.map((targetId) => toObjectId(targetId, "targetId"));

  const [counts, currentUserLikes] = await Promise.all([
    Like.aggregate([
      {
        $match: {
          targetType,
          targetId: { $in: normalizedTargetIds },
        },
      },
      {
        $group: {
          _id: "$targetId",
          count: { $sum: 1 },
        },
      },
    ]),
    currentUserId
      ? Like.find({
          targetType,
          targetId: { $in: normalizedTargetIds },
          userId: currentUserId,
        }).select("targetId")
      : [],
  ]);

  const summaryMap = {};

  targetIds.forEach((targetId) => {
    summaryMap[targetId.toString()] = buildEmptySummary();
  });

  counts.forEach((row) => {
    const targetId = row._id.toString();
    const summary = summaryMap[targetId];

    if (!summary) {
      return;
    }

    summary.total = row.count;
  });

  currentUserLikes.forEach((like) => {
    const targetId = like.targetId.toString();
    const summary = summaryMap[targetId];

    if (!summary) {
      return;
    }

    summary.likedByCurrentUser = true;
  });

  return summaryMap;
};

export const getLikeSummaryForTarget = async ({ targetType, targetId, currentUserId = null }) => {
  const summaries = await buildLikeSummaryMap({
    targetType,
    targetIds: [targetId],
    currentUserId,
  });

  return summaries[targetId.toString()] || buildEmptySummary();
};
