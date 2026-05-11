import Friendship from "../models/friendshipModel.js";
import mongoose from "mongoose";
import Post from "../models/postModel.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";
import { updateFirebaseUserDisplayName } from "../config/firebaseAdmin.js";

const ABOUT_MAX_LENGTH = 160;

const normalizeDisplayName = (displayName) =>
  typeof displayName === "string" ? displayName.trim() : "";

const normalizeBio = (bio) => (typeof bio === "string" ? bio.trim() : "");

const normalizePhotoUrl = (photoURL) => (typeof photoURL === "string" ? photoURL.trim() : "");

const getResolvedProfileImage = (user) => normalizePhotoUrl(user?.profileImage);

const getResolvedGooglePhotoUrl = (user) =>
  normalizePhotoUrl(user?.googlePhotoURL) || normalizePhotoUrl(user?.photoURL);

const getResolvedDisplayPhotoUrl = (user) =>
  getResolvedProfileImage(user) || getResolvedGooglePhotoUrl(user);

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
    mediaType: { $in: ["image", "video"] },
    $or: filters,
  };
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
  const [profilePosts, postsCount, friendsCount] = await Promise.all([
    Post.find(profilePostsFilter).sort({ createdAt: -1 }).lean(),
    Post.countDocuments(profilePostsFilter),
    Friendship.countDocuments({
      $or: [{ userA: user._id }, { userB: user._id }],
    }),
  ]);

  return {
    id: user._id.toString(),
    firebaseUid: user.firebaseUid,
    email: user.email,
    displayName: user.displayName,
    photoURL: getResolvedDisplayPhotoUrl(user),
    profileImage: getResolvedProfileImage(user),
    googlePhotoURL: getResolvedGooglePhotoUrl(user),
    bio: user.bio || "",
    fcmToken: user.fcmToken,
    provider: user.provider,
    emailVerified: user.emailVerified,
    lastLoginAt: user.lastLoginAt,
    profileStats: {
      posts: postsCount,
      friends: friendsCount,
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

  const hasProfileImageUpdate =
    Object.prototype.hasOwnProperty.call(updates, "profileImage") ||
    Object.prototype.hasOwnProperty.call(updates, "photoURL");

  if (hasProfileImageUpdate) {
    const nextProfileImage = normalizePhotoUrl(updates.profileImage ?? updates.photoURL);
    const nextGooglePhotoURL = getResolvedGooglePhotoUrl(currentUser);

    nextUpdates.profileImage = nextProfileImage;
    nextUpdates.photoURL = nextProfileImage || nextGooglePhotoURL;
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
export const getPublicProfiles = async (limit = 20) => {
  const users = await User.find().limit(limit).sort({ lastLoginAt: -1 }).lean();

  return users.map((user) => ({
    id: user._id.toString(),
    username: user.displayName || "User",
    displayName: user.displayName || "User",
    avatarUrl: getResolvedDisplayPhotoUrl(user),
    isVerified: false,
  }));
};
