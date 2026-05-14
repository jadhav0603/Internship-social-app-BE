import Friendship from "../models/friendshipModel.js";
import mongoose from "mongoose";
import Post from "../models/postModel.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";
import { updateFirebaseUserDisplayName } from "../config/firebaseAdmin.js";

const ABOUT_MAX_LENGTH = 160;
const COVER_THEME_IDS = new Set([
  "indigoPulse",
  "violetDepth",
  "pinkOrbit",
  "cyanCurrent",
  "sunsetFlare",
  "emeraldFlow",
  "graphiteGlow",
  "neonMuse",
]);
const DEFAULT_AVATAR_URL =
  "https://res.cloudinary.com/dkrmoi6r8/image/upload/v1778671126/image-Photoroom_cw8izx.png";

const normalizeDisplayName = (displayName) =>
  typeof displayName === "string" ? displayName.trim() : "";

const normalizeBio = (bio) => (typeof bio === "string" ? bio.trim() : "");

const normalizePhotoUrl = (photoURL) => (typeof photoURL === "string" ? photoURL.trim() : "");
const normalizeCoverTheme = (coverTheme) =>
  typeof coverTheme === "string" ? coverTheme.trim() : "";

const getResolvedCoverImage = (user) => normalizePhotoUrl(user?.coverImg);
const getResolvedCoverTheme = (user) => normalizeCoverTheme(user?.coverTheme);

const getResolvedProfileImage = (user) =>
  normalizePhotoUrl(user?.profileImage);

const getResolvedGooglePhotoUrl = (user) =>
  normalizePhotoUrl(user?.googlePhotoURL);

const getResolvedDisplayPhotoUrl = (user) =>
  getResolvedProfileImage(user) ||
  normalizePhotoUrl(user?.googlePhotoURL) ||
  normalizePhotoUrl(user?.photoURL) ||
  DEFAULT_AVATAR_URL;

const getProfilePostsFilter = (user) => {
  const mongoUserId = user?._id ? user._id.toString() : "";
  const filters = [];

  if (mongoUserId) {
    filters.push({ userId: mongoUserId });
  }

  if (user?.firebaseUid) {
    filters.push({ firebaseUid: user.firebaseUid });
  }

  if (user?._id) {
    filters.push({ author: user._id });
  }

  return {
    isActive: true,
    $and: [
      {
        $or: [
          { postType: { $in: ["image", "video"] } },
          { mediaType: { $in: ["image", "video"] } },
        ],
      },
      { $or: filters },
    ],
  };
};

const getExistingFriendIds = async (userId) => {
  const friendships = await Friendship.find({
    $or: [{ userA: userId }, { userB: userId }],
  }).select("userA userB");

  if (friendships.length === 0) {
    return [];
  }

  const candidateIds = Array.from(
    new Set(
      friendships
        .map((row) => (row.userA.equals(userId) ? row.userB.toString() : row.userA.toString()))
        .filter(Boolean),
    ),
  );

  if (candidateIds.length === 0) {
    return [];
  }

  const existingUsers = await User.find({
    _id: { $in: candidateIds.map((id) => new mongoose.Types.ObjectId(id)) },
  }).select("_id displayName photoURL googlePhotoURL profileImage");

  return existingUsers.map((u) => ({
    id: u._id.toString(),
    displayName: u.displayName || "User",
    photoURL: u.profileImage || u.googlePhotoURL || u.photoURL || DEFAULT_AVATAR_URL,
  }));
};

const toProfilePost = (post) => {
  const mediaType = post.media?.resourceType || post.mediaType || "image";
  const mediaUrl = post.media?.secureUrl || normalizePhotoUrl(post.mediaUrl);
  const thumbnailUrl =
    normalizePhotoUrl(post.media?.thumbnailUrl) ||
    (mediaType === "video" ? normalizePhotoUrl(post.mediaUrl) : mediaUrl);

  return {
    id: post._id.toString(),
    image: thumbnailUrl || mediaUrl,
    mediaUrl,
    mediaType,
    thumbnailUrl,
  };
};

const getProfilePayload = async (user) => {
  const profilePostsFilter = getProfilePostsFilter(user);
  const [profilePosts, postsCount, friendIds] = await Promise.all([
    Post.find(profilePostsFilter).sort({ createdAt: -1 }).lean(),
    Post.countDocuments(profilePostsFilter),
    getExistingFriendIds(user._id),
  ]);

  return {
    id: user._id.toString(),
    firebaseUid: user.firebaseUid,
    email: user.email,
    displayName: user.displayName,
    photoURL: getResolvedDisplayPhotoUrl(user),
    coverImg: getResolvedCoverImage(user),
    coverTheme: getResolvedCoverTheme(user),
    googlePhotoURL: getResolvedGooglePhotoUrl(user),
    bio: user.bio || "",
    fcmToken: user.fcmToken,
    provider: user.provider,
    emailVerified: user.emailVerified,
    lastLoginAt: user.lastLoginAt,
    profileStats: {
      posts: postsCount,
      friends: friendIds.length,
    },
    profilePosts: profilePosts.map(toProfilePost),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

export const getProfileByFirebaseUid = async (firebaseUid) => {
  const user = await User.findOne({ firebaseUid });

  if (!user) {
    return null;
  }

  return getProfilePayload(user);
};

export const getProfileByIdentifier = async (identifier) => {
  const normalizedIdentifier = typeof identifier === "string" ? identifier.trim() : "";

  if (!normalizedIdentifier) {
    return null;
  }

  const orFilters = [{ firebaseUid: normalizedIdentifier }];

  if (mongoose.isValidObjectId(normalizedIdentifier)) {
    orFilters.push({ _id: normalizedIdentifier });
  }

  const user = await User.findOne({ $or: orFilters });

  if (!user) {
    return null;
  }

  return getProfilePayload(user);
};

export const getProfileById = async (userId) => {
  const normalizedUserId = typeof userId === "string" ? userId.trim() : "";

  if (!normalizedUserId || !mongoose.Types.ObjectId.isValid(normalizedUserId)) {
    return null;
  }

  const user = await User.findById(normalizedUserId);

  if (!user) {
    return null;
  }

  return getProfilePayload(user);
};

export const updateProfileByFirebaseUid = async (firebaseUid, updates = {}) => {
  const currentUser = await User.findOne({ firebaseUid });

  if (!currentUser) {
    return null;
  }

  const nextUpdates = {};
  let hasDisplayNameChange = false;

  if (Object.prototype.hasOwnProperty.call(updates, "displayName")) {
    nextUpdates.displayName = normalizeDisplayName(updates.displayName);
    hasDisplayNameChange =
      Boolean(nextUpdates.displayName) && nextUpdates.displayName !== normalizeDisplayName(currentUser.displayName);
  }

  const hasAboutUpdate =
    Object.prototype.hasOwnProperty.call(updates, "about") ||
    Object.prototype.hasOwnProperty.call(updates, "bio");

  if (hasAboutUpdate) {
    const nextBio = normalizeBio(
      Object.prototype.hasOwnProperty.call(updates, "about")
        ? updates.about
        : updates.bio,
    );

    if (nextBio.length > ABOUT_MAX_LENGTH) {
      throw new Error(`Bio must be ${ABOUT_MAX_LENGTH} characters or fewer.`);
    }

    nextUpdates.bio = nextBio;
  }

  if (Object.prototype.hasOwnProperty.call(updates, "photoURL")) {
    nextUpdates.photoURL = normalizePhotoUrl(updates.photoURL);
  }

  if (Object.prototype.hasOwnProperty.call(updates, "coverImg")) {
    nextUpdates.coverImg = normalizePhotoUrl(updates.coverImg);
  }

  if (Object.prototype.hasOwnProperty.call(updates, "coverTheme")) {
    const nextCoverTheme = normalizeCoverTheme(updates.coverTheme);

    if (nextCoverTheme && !COVER_THEME_IDS.has(nextCoverTheme)) {
      throw new Error("Invalid cover theme selected.");
    }

    nextUpdates.coverTheme = nextCoverTheme;
  }

  if (Object.prototype.hasOwnProperty.call(nextUpdates, "coverImg") && nextUpdates.coverImg) {
    nextUpdates.coverTheme = "";
  }

  if (Object.prototype.hasOwnProperty.call(nextUpdates, "coverTheme") && nextUpdates.coverTheme) {
    nextUpdates.coverImg = "";
  }

  const nextGooglePhotoURL = getResolvedGooglePhotoUrl(currentUser);
  const nextProfileImage = Object.prototype.hasOwnProperty.call(nextUpdates, "photoURL")
    ? nextUpdates.photoURL
    : normalizePhotoUrl(currentUser.profileImage);

  if (Object.prototype.hasOwnProperty.call(updates, "photoURL")) {
    nextUpdates.profileImage = nextProfileImage;
    nextUpdates.photoURL = nextProfileImage || nextGooglePhotoURL || DEFAULT_AVATAR_URL;
  }

  if (hasDisplayNameChange) {
    await updateFirebaseUserDisplayName(firebaseUid, nextUpdates.displayName);
  }

  const user = await User.findOneAndUpdate(
    { firebaseUid },
    { $set: nextUpdates },
    {
      returnDocument: "after",
      runValidators: true,
    },
  );

  if (!user) {
    return null;
  }

  if (hasAboutUpdate) {
    await UserSettings.findOneAndUpdate(
      { userId: user._id },
      {
        $setOnInsert: { userId: user._id },
        $set: { "profile.bio": nextUpdates.bio },
      },
      {
        upsert: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      },
    );
  }

  return getProfilePayload(user);
};
