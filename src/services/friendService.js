import mongoose from "mongoose";
import FriendRequest from "../models/friendRequestModel.js";
import Friendship from "../models/friendshipModel.js";
import User from "../models/userModel.js";
import { createAndPushNotification } from "./notificationService.js";
import { NOTIFICATION_TYPE } from "../models/notificationModel.js";
import {
  deleteFriendRequestNotificationsByRequestId,
  promoteFriendRequestNotificationToAccepted,
} from "../repositories/notificationRepository.js";

class ServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

const toObjectId = (value, fieldName) => {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new ServiceError(`Invalid ${fieldName}.`, 400);
  }

  return new mongoose.Types.ObjectId(value);
};

const normalizePair = (userIdA, userIdB) => {
  const a = userIdA.toString();
  const b = userIdB.toString();

  return a < b ? { userA: userIdA, userB: userIdB } : { userA: userIdB, userB: userIdA };
};

const parsePagination = (page, limit) => {
  const parsedPage = Number(page);
  const parsedLimit = Number(limit);

  const safePage = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : 1;
  const safeLimitRaw = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : 10;
  const safeLimit = Math.min(safeLimitRaw, 50);

  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  };
};

const parseSortOrder = (sortRaw) => {
  const normalized = typeof sortRaw === "string" ? sortRaw.trim().toLowerCase() : "";
  return normalized === "oldest" ? 1 : -1;
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toPublicUser = (user) => ({
  id: user._id.toString(),
  firebaseUid: user.firebaseUid || "",
  displayName: user.displayName,
  email: user.email,
  photoURL: user.photoURL || user.googlePhotoURL || "",
});

const extractId = (value) => {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (value instanceof mongoose.Types.ObjectId) {
    return value.toString();
  }

  if (value?._id) {
    return value._id.toString();
  }

  return String(value);
};

const toFriendRequestResponse = (friendRequest) => ({
  id: friendRequest._id.toString(),
  senderId: extractId(friendRequest.senderId),
  receiverId: extractId(friendRequest.receiverId),
  status: friendRequest.status,
  respondedAt: friendRequest.respondedAt,
  createdAt: friendRequest.createdAt,
  updatedAt: friendRequest.updatedAt,
});

const findActorByFirebaseUid = async (firebaseUid) => {
  const user = await User.findOne({ firebaseUid });

  if (!user) {
    throw new ServiceError("User profile not found in database.", 404);
  }

  return user;
};

const getNotificationActorName = (user) => user?.displayName || user?.email || "Someone";

const createFriendship = async (userId1, userId2) => {
  const { userA, userB } = normalizePair(userId1, userId2);

  try {
    await Friendship.create({ userA, userB });
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }
  }
};

const getFriendIds = async (userId) => {
  const friendships = await Friendship.find({
    $or: [{ userA: userId }, { userB: userId }],
  }).select("userA userB");

  return friendships.map((row) =>
    row.userA.equals(userId) ? row.userB.toString() : row.userA.toString(),
  );
};

const getPendingCounterpartyIds = async (userId) => {
  const pending = await FriendRequest.find({
    status: "pending",
    $or: [{ senderId: userId }, { receiverId: userId }],
  }).select("senderId receiverId");

  const ids = new Set();
  pending.forEach((row) => {
    if (row.senderId.equals(userId)) {
      ids.add(row.receiverId.toString());
      return;
    }

    ids.add(row.senderId.toString());
  });

  return ids;
};

export const sendFriendRequest = async (firebaseUid, receiverIdRaw) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const receiverId = toObjectId(receiverIdRaw, "receiverId");

  if (actor._id.equals(receiverId)) {
    throw new ServiceError("You cannot send a friend request to yourself.", 400);
  }

  const receiver = await User.findById(receiverId);
  if (!receiver) {
    throw new ServiceError("Receiver not found.", 404);
  }

  const { userA, userB } = normalizePair(actor._id, receiverId);
  const existingFriendship = await Friendship.findOne({ userA, userB }).select("_id");
  if (existingFriendship) {
    throw new ServiceError("Users are already friends.", 409);
  }

  const reversePendingRequest = await FriendRequest.findOne({
    senderId: receiverId,
    receiverId: actor._id,
    status: "pending",
  });

  if (reversePendingRequest) {
    reversePendingRequest.status = "accepted";
    reversePendingRequest.respondedAt = new Date();
    await reversePendingRequest.save();

    await createFriendship(actor._id, receiverId);

    await promoteFriendRequestNotificationToAccepted({
      recipientId: actor._id,
      requestId: reversePendingRequest._id,
    });

    await createAndPushNotification({
      recipientId: receiverId.toString(),
      actorId: actor._id.toString(),
      type: NOTIFICATION_TYPE.FRIEND_ACCEPTED,
      requestId: reversePendingRequest._id.toString(),
      title: "Friend request accepted",
      body: `${getNotificationActorName(actor)} accepted your friend request.`,
      data: {
        actorId: actor._id.toString(),
        requestId: reversePendingRequest._id.toString(),
        cta: "view_profile",
      },
    });

    await createAndPushNotification({
      recipientId: actor._id.toString(),
      actorId: receiverId.toString(),
      type: NOTIFICATION_TYPE.FRIEND_ACCEPTED,
      requestId: reversePendingRequest._id.toString(),
      title: "You are now friends",
      body: `You are now friends with ${getNotificationActorName(receiver)}.`,
      data: {
        actorId: receiverId.toString(),
        requestId: reversePendingRequest._id.toString(),
        cta: "view_profile",
      },
    });

    return {
      statusCode: 200,
      message: "Friend request auto-accepted.",
      data: {
        request: toFriendRequestResponse(reversePendingRequest),
      },
    };
  }

  try {
    const createdRequest = await FriendRequest.create({
      senderId: actor._id,
      receiverId,
      status: "pending",
    });

    await createAndPushNotification({
      recipientId: receiverId.toString(),
      actorId: actor._id.toString(),
      type: NOTIFICATION_TYPE.FRIEND_REQUEST,
      requestId: createdRequest._id.toString(),
      title: "New friend request",
      body: `${actor.displayName || "Someone"} sent you a friend request.`,
      data: { actorId: actor._id.toString(), requestId: createdRequest._id.toString() },
    });

    return {
      statusCode: 201,
      message: "Friend request sent successfully.",
      data: {
        request: toFriendRequestResponse(createdRequest),
      },
    };
  } catch (error) {
    if (error?.code === 11000) {
      throw new ServiceError("Friend request is already pending.", 409);
    }

    throw error;
  }
};

export const respondToFriendRequest = async (firebaseUid, requestIdRaw, action) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const requestId = toObjectId(requestIdRaw, "requestId");

  if (!["accept", "reject"].includes(action)) {
    throw new ServiceError("Action must be either accept or reject.", 400);
  }

  const request = await FriendRequest.findById(requestId);
  if (!request) {
    throw new ServiceError("Friend request not found.", 404);
  }

  if (!request.receiverId.equals(actor._id)) {
    throw new ServiceError("Only the receiver can respond to this friend request.", 403);
  }

  if (request.status !== "pending") {
    throw new ServiceError("Friend request is no longer pending.", 409);
  }

  request.status = action === "accept" ? "accepted" : "rejected";
  request.respondedAt = new Date();
  await request.save();

  if (action === "accept") {
    await createFriendship(request.senderId, request.receiverId);

    const sender = await User.findById(request.senderId).select("displayName email");

    await promoteFriendRequestNotificationToAccepted({
      recipientId: actor._id,
      requestId: request._id,
    });

    await createAndPushNotification({
      recipientId: request.senderId.toString(),
      actorId: actor._id.toString(),
      type: NOTIFICATION_TYPE.FRIEND_ACCEPTED,
      requestId: request._id.toString(),
      title: "Friend request accepted",
      body: `${getNotificationActorName(actor)} accepted your friend request.`,
      data: {
        actorId: actor._id.toString(),
        requestId: request._id.toString(),
        cta: "view_profile",
      },
    });

    await createAndPushNotification({
      recipientId: actor._id.toString(),
      actorId: request.senderId.toString(),
      type: NOTIFICATION_TYPE.FRIEND_ACCEPTED,
      requestId: request._id.toString(),
      title: "You are now friends",
      body: `You are now friends with ${getNotificationActorName(sender)}.`,
      data: {
        actorId: request.senderId.toString(),
        requestId: request._id.toString(),
        cta: "view_profile",
      },
    });
  }

  return {
    statusCode: 200,
    message: action === "accept" ? "Friend request accepted." : "Friend request rejected.",
    data: {
      request: toFriendRequestResponse(request),
    },
  };
};

export const cancelOutgoingFriendRequest = async (firebaseUid, requestIdRaw) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const requestId = toObjectId(requestIdRaw, "requestId");

  const request = await FriendRequest.findById(requestId);
  if (!request) {
    throw new ServiceError("Friend request not found.", 404);
  }

  if (!request.senderId.equals(actor._id)) {
    throw new ServiceError("Only the sender can cancel this friend request.", 403);
  }

  if (request.status !== "pending") {
    throw new ServiceError("Only pending friend requests can be cancelled.", 409);
  }

  await FriendRequest.deleteOne({ _id: request._id });
  await deleteFriendRequestNotificationsByRequestId({ requestId: request._id });

  return {
    statusCode: 200,
    message: "Friend request cancelled.",
    data: null,
  };
};

export const getIncomingFriendRequests = async (firebaseUid, page, limit) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const paging = parsePagination(page, limit);

  const [rows, total] = await Promise.all([
    FriendRequest.find({ receiverId: actor._id, status: "pending" })
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .populate("senderId", "displayName email photoURL"),
    FriendRequest.countDocuments({ receiverId: actor._id, status: "pending" }),
  ]);

  return {
    statusCode: 200,
    message: "Incoming friend requests fetched successfully.",
    data: {
      items: rows.map((row) => ({
        ...toFriendRequestResponse(row),
        sender: row.senderId ? toPublicUser(row.senderId) : null,
      })),
      page: paging.page,
      limit: paging.limit,
      total,
    },
  };
};

export const getOutgoingFriendRequests = async (firebaseUid, page, limit) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const paging = parsePagination(page, limit);

  const [rows, total] = await Promise.all([
    FriendRequest.find({ senderId: actor._id, status: "pending" })
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .populate("receiverId", "displayName email photoURL"),
    FriendRequest.countDocuments({ senderId: actor._id, status: "pending" }),
  ]);

  return {
    statusCode: 200,
    message: "Outgoing friend requests fetched successfully.",
    data: {
      items: rows.map((row) => ({
        ...toFriendRequestResponse(row),
        receiver: row.receiverId ? toPublicUser(row.receiverId) : null,
      })),
      page: paging.page,
      limit: paging.limit,
      total,
    },
  };
};

export const getFriendList = async (firebaseUid, targetUserIdRaw, page, limit, query, sort) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const targetId = targetUserIdRaw ? toObjectId(targetUserIdRaw, "targetUserId") : actor._id;
  const paging = parsePagination(page, limit);
  const sortOrder = parseSortOrder(sort);
  const normalizedQuery = typeof query === "string" ? query.trim() : "";
  const regex = normalizedQuery ? new RegExp(escapeRegex(normalizedQuery), "i") : null;

  const pipeline = [
    {
      $match: {
        $or: [{ userA: targetId }, { userB: targetId }],
      },
    },
    {
      $addFields: {
        friendId: {
          $cond: [{ $eq: ["$userA", targetId] }, "$userB", "$userA"],
        },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "friendId",
        foreignField: "_id",
        as: "friendUser",
      },
    },
    {
      $unwind: "$friendUser",
    },
  ];

  if (regex) {
    pipeline.push({
      $match: {
        $or: [{ "friendUser.displayName": regex }, { "friendUser.email": regex }],
      },
    });
  }

  pipeline.push(
    { $sort: { createdAt: sortOrder, _id: sortOrder } },
    {
      $facet: {
        items: [
          { $skip: paging.skip },
          { $limit: paging.limit },
          {
            $project: {
              _id: "$friendUser._id",
              firebaseUid: "$friendUser.firebaseUid",
              displayName: "$friendUser.displayName",
              email: "$friendUser.email",
              photoURL: "$friendUser.photoURL",
              googlePhotoURL: "$friendUser.googlePhotoURL",
            },
          },
        ],
        metadata: [{ $count: "total" }],
      },
    },
  );

  const [result] = await Friendship.aggregate(pipeline);
  const items = result?.items || [];
  const total = result?.metadata?.[0]?.total || 0;

  return {
    statusCode: 200,
    message: "Friend list fetched successfully.",
    data: {
      items: items.map(toPublicUser),
      page: paging.page,
      limit: paging.limit,
      total,
    },
  };
};

export const getUserDirectory = async (firebaseUid, page, limit) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const paging = parsePagination(page, limit);

  const [items, total] = await Promise.all([
    User.find({ _id: { $ne: actor._id } })
      .select("firebaseUid displayName email photoURL googlePhotoURL lastLoginAt createdAt")
      .sort({ lastLoginAt: -1, createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit),
    User.countDocuments({ _id: { $ne: actor._id } }),
  ]);

  return {
    statusCode: 200,
    message: "User directory fetched successfully.",
    data: {
      items: items.map((user) => ({
        ...toPublicUser(user),
        lastLoginAt: user.lastLoginAt,
      })),
      page: paging.page,
      limit: paging.limit,
      total,
    },
  };
};

export const getSuggestedUsers = async (firebaseUid, page, limit) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const paging = parsePagination(page, limit);

  const [friendIds, pendingSet] = await Promise.all([
    getFriendIds(actor._id),
    getPendingCounterpartyIds(actor._id),
  ]);

  const excludeIds = new Set([actor._id.toString(), ...friendIds, ...pendingSet]);

  const query = {
    _id: {
      $nin: Array.from(excludeIds).map((id) => new mongoose.Types.ObjectId(id)),
    },
  };

  const [items, total] = await Promise.all([
    User.find(query)
      .select("displayName email photoURL createdAt")
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit),
    User.countDocuments(query),
  ]);

  return {
    statusCode: 200,
    message: "Suggested users fetched successfully.",
    data: {
      items: items.map(toPublicUser),
      page: paging.page,
      limit: paging.limit,
      total,
    },
  };
};

export const searchUsers = async (firebaseUid, query, page, limit) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const paging = parsePagination(page, limit);
  const normalizedQuery = typeof query === "string" ? query.trim() : "";

  if (!normalizedQuery) {
    throw new ServiceError("Search query is required.", 400);
  }

  const regex = new RegExp(escapeRegex(normalizedQuery), "i");

  const [friends, pending] = await Promise.all([
    getFriendIds(actor._id),
    FriendRequest.find({
      status: "pending",
      $or: [{ senderId: actor._id }, { receiverId: actor._id }],
    }).select("senderId receiverId"),
  ]);

  const friendSet = new Set(friends);
  const outgoingSet = new Set();
  const incomingSet = new Set();

  pending.forEach((row) => {
    if (row.senderId.equals(actor._id)) {
      outgoingSet.add(row.receiverId.toString());
    } else {
      incomingSet.add(row.senderId.toString());
    }
  });

  const baseQuery = {
    _id: { $ne: actor._id },
    $or: [{ displayName: regex }, { email: regex }],
  };

  const [items, total] = await Promise.all([
    User.find(baseQuery)
      .select("displayName email photoURL createdAt")
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit),
    User.countDocuments(baseQuery),
  ]);

  return {
    statusCode: 200,
    message: "Users fetched successfully.",
    data: {
      items: items.map((user) => {
        const id = user._id.toString();
        return {
          ...toPublicUser(user),
          isFriend: friendSet.has(id),
          hasPendingIncoming: incomingSet.has(id),
          hasPendingOutgoing: outgoingSet.has(id),
        };
      }),
      page: paging.page,
      limit: paging.limit,
      total,
    },
  };
};

export const serviceErrorToResponse = (error) => {
  if (error instanceof ServiceError) {
    return {
      statusCode: error.statusCode,
      message: error.message,
    };
  }

  return {
    statusCode: 500,
    message: error.message || "Something went wrong.",
  };
};

// ─── Unfriend ──────────────────────────────────────────────────────────────────

export const removeFriendship = async (firebaseUid, friendUserIdRaw) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const friendUserId = toObjectId(friendUserIdRaw, "friendUserId");

  if (actor._id.equals(friendUserId)) {
    throw new ServiceError("You cannot unfriend yourself.", 400);
  }

  const { userA, userB } = normalizePair(actor._id, friendUserId);
  const deleted = await Friendship.findOneAndDelete({ userA, userB });

  if (!deleted) {
    throw new ServiceError("Friendship not found.", 404);
  }

  return {
    statusCode: 200,
    message: "Friend removed successfully.",
    data: null,
  };
};

// ─── Mutual Friends ────────────────────────────────────────────────────────────

export const getMutualFriends = async (firebaseUid, targetUserIdRaw, page, limit, query, sort) => {
  const actor = await findActorByFirebaseUid(firebaseUid);
  const targetUserId = toObjectId(targetUserIdRaw, "targetUserId");
  const paging = parsePagination(page, limit);
  const sortOrder = parseSortOrder(sort);
  const normalizedQuery = typeof query === "string" ? query.trim() : "";
  const regex = normalizedQuery ? new RegExp(escapeRegex(normalizedQuery), "i") : null;

  // Get both users' friend ID sets in parallel.
  const [actorFriendIds, targetFriendIds] = await Promise.all([
    getFriendIds(actor._id),
    getFriendIds(targetUserId),
  ]);

  const actorSet = new Set(actorFriendIds);
  const mutualIds = targetFriendIds.filter((id) => actorSet.has(id));

  if (mutualIds.length === 0) {
    return {
      statusCode: 200,
      message: "Mutual friends fetched successfully.",
      data: { items: [], total: 0, page: paging.page, limit: paging.limit },
    };
  }

  const mutualObjectIds = mutualIds.map((id) => new mongoose.Types.ObjectId(id));

  const pipeline = [
    {
      $match: {
        $or: [{ userA: actor._id }, { userB: actor._id }],
      },
    },
    {
      $addFields: {
        friendId: {
          $cond: [{ $eq: ["$userA", actor._id] }, "$userB", "$userA"],
        },
      },
    },
    {
      $match: {
        friendId: { $in: mutualObjectIds },
      },
    },
    {
      $lookup: {
        from: "users",
        localField: "friendId",
        foreignField: "_id",
        as: "friendUser",
      },
    },
    {
      $unwind: "$friendUser",
    },
  ];

  if (regex) {
    pipeline.push({
      $match: {
        $or: [{ "friendUser.displayName": regex }, { "friendUser.email": regex }],
      },
    });
  }

  pipeline.push(
    { $sort: { createdAt: sortOrder, _id: sortOrder } },
    {
      $facet: {
        items: [
          { $skip: paging.skip },
          { $limit: paging.limit },
          {
            $project: {
              _id: "$friendUser._id",
              firebaseUid: "$friendUser.firebaseUid",
              displayName: "$friendUser.displayName",
              email: "$friendUser.email",
              photoURL: "$friendUser.photoURL",
              googlePhotoURL: "$friendUser.googlePhotoURL",
            },
          },
        ],
        metadata: [{ $count: "total" }],
      },
    },
  );

  const [result] = await Friendship.aggregate(pipeline);
  const items = result?.items || [];
  const total = result?.metadata?.[0]?.total || 0;

  return {
    statusCode: 200,
    message: "Mutual friends fetched successfully.",
    data: {
      items: items.map(toPublicUser),
      total,
      page: paging.page,
      limit: paging.limit,
    },
  };
};
