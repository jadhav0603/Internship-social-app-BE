import Post from "../models/postModel.js";
import User from "../models/userModel.js";
import env from "../config/env.js";

const MAX_CAPTION_LENGTH = 500;
const MAX_LOCATION_LENGTH = 120;
const SUPPORTED_RESOURCE_TYPES = new Set(["image", "video"]);
const SUPPORTED_PRIVACY_VALUES = new Set(["public", "friends", "private"]);

const normalizeText = (value = "") => String(value).trim();

const buildUsername = (user) => {
  const source =
    normalizeText(user.displayName) ||
    normalizeText(user.email).split("@")[0] ||
    "user";

  return source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "") || "user";
};

const getVideoThumbnailUrl = (publicId) => {
  if (!env.cloudinaryCloudName || !publicId) {
    return "";
  }

  return `https://res.cloudinary.com/${env.cloudinaryCloudName}/video/upload/so_0/${publicId}.jpg`;
};

const extractCloudinaryPublicId = (secureUrl = "") => {
  const normalizedUrl = normalizeText(secureUrl);

  if (!normalizedUrl || !env.cloudinaryCloudName) {
    return "";
  }

  const uploadMarker = "/upload/";
  const markerIndex = normalizedUrl.indexOf(uploadMarker);

  if (markerIndex === -1) {
    return "";
  }

  const assetPath = normalizedUrl.slice(markerIndex + uploadMarker.length);
  const withoutVersion = assetPath.replace(/^v\d+\//, "");
  const cleanPath = withoutVersion.split("?")[0];

  return cleanPath.replace(/\.[^/.]+$/, "");
};

const normalizePrivacy = (value = "public") => {
  const privacy = normalizeText(value) || "public";

  if (!SUPPORTED_PRIVACY_VALUES.has(privacy)) {
    throw new Error("Privacy must be public, friends, or private.");
  }

  return privacy;
};

const normalizeMedia = (media = {}, fallbackMediaUrl = "", fallbackMediaType = "") => {
  const secureUrl = normalizeText(media.secureUrl) || normalizeText(fallbackMediaUrl);
  const resourceType = normalizeText(media.resourceType) || normalizeText(fallbackMediaType);
  const publicId = normalizeText(media.publicId) || extractCloudinaryPublicId(secureUrl);
  const thumbnailUrl =
    normalizeText(media.thumbnailUrl) ||
    (resourceType === "video" ? getVideoThumbnailUrl(publicId) : secureUrl);
  const width = Number(media.width) || 0;
  const height = Number(media.height) || 0;
  const aspectRatio = width > 0 && height > 0 ? width / height : 1;

  if (!SUPPORTED_RESOURCE_TYPES.has(resourceType)) {
    throw new Error("Post media must be an image or video.");
  }

  if (!secureUrl || !publicId) {
    throw new Error("Uploaded media information is incomplete.");
  }

  return {
    resourceType,
    secureUrl,
    publicId,
    thumbnailUrl,
    format: normalizeText(media.format),
    width,
    height,
    duration: Number(media.duration) || 0,
    bytes: Number(media.bytes) || 0,
    aspectRatio,
  };
};

const toPostResponse = (post, user) => {
  const hasMediaObject = Boolean(post.media?.resourceType && post.media?.secureUrl);
  const fallbackMediaType = normalizeText(post.mediaType);
  const fallbackMediaUrl = normalizeText(post.mediaUrl);
  const mediaPreviewUrl = hasMediaObject
    ? post.media.resourceType === "video"
      ? post.media.thumbnailUrl || getVideoThumbnailUrl(post.media.publicId)
      : post.media.secureUrl
    : fallbackMediaType === "video"
      ? fallbackMediaUrl
      : fallbackMediaUrl;
  const fallbackUsernameBase =
    normalizeText(user?.displayName) ||
    normalizeText(user?.email) ||
    `user-${post.userId || post.firebaseUid || "social"}`;

  return {
    id: post._id.toString(),
    user: {
      id: user?._id?.toString() || post.userId || post.firebaseUid,
      username: user ? buildUsername(user) : buildUsername({ displayName: fallbackUsernameBase, email: "" }),
      displayName: user?.displayName || user?.email || "User",
      avatarUrl: user?.photoURL || `https://i.pravatar.cc/150?u=${post.userId || post.firebaseUid}`,
      isVerified: Boolean(user?.emailVerified),
    },
    location: post.location,
    imageUrl: mediaPreviewUrl,
    mediaUrl: hasMediaObject ? post.media.secureUrl : fallbackMediaUrl,
    mediaType: hasMediaObject ? post.media.resourceType : fallbackMediaType || undefined,
    thumbnailUrl: mediaPreviewUrl,
    caption: post.caption,
    likesCount: post.likesCount,
    commentsCount: post.commentsCount,
    sharesCount: post.sharesCount,
    isLiked: false,
    isBookmarked: false,
    createdAt: post.createdAt.toISOString(),
    aspectRatio: hasMediaObject ? post.media.aspectRatio || 1 : 1,
    privacy: post.privacy,
  };
};

export const getPostsByFirebaseUid = async (firebaseUid) => {
  const author = await User.findOne({ firebaseUid });
  const mongoUserId = author?._id ? author._id.toString() : "";

  const filters = [];

  if (mongoUserId) {
    filters.push({ userId: mongoUserId, isActive: true });
  }

  filters.push({ firebaseUid, isActive: true });

  if (author?._id) {
    filters.push({ author: author._id, isActive: true });
  }

  const posts = await Post.find({ $or: filters }).sort({ createdAt: -1 });

  return posts.map((post) => toPostResponse(post, author));
};

export const createPost = async (firebaseUid, payload = {}) => {
  const author = await User.findOne({ firebaseUid });

  const caption = normalizeText(payload.caption);
  const location = normalizeText(payload.location);
  const privacy = normalizePrivacy(payload.privacy);
  const mediaUrl = normalizeText(payload.mediaUrl);
  const mediaType = normalizeText(payload.mediaType);
  const media =
    payload.media || mediaUrl
      ? normalizeMedia(payload.media, mediaUrl, mediaType)
      : null;
  const normalizedMediaUrl = media?.secureUrl || mediaUrl;
  const normalizedMediaType = media?.resourceType || mediaType;

  if (!caption && !normalizedMediaUrl) {
    throw new Error("Caption or mediaUrl is required.");
  }

  if (normalizedMediaUrl && !normalizedMediaType) {
    throw new Error("mediaType is required when mediaUrl is provided.");
  }

  if (caption.length > MAX_CAPTION_LENGTH) {
    throw new Error(`Caption cannot exceed ${MAX_CAPTION_LENGTH} characters.`);
  }

  if (location.length > MAX_LOCATION_LENGTH) {
    throw new Error(`Location cannot exceed ${MAX_LOCATION_LENGTH} characters.`);
  }

  const postPayload = {
    firebaseUid,
    userId: author?._id ? author._id.toString() : firebaseUid,
    caption,
    location,
    mediaUrl: normalizedMediaUrl,
    mediaType: normalizedMediaType || undefined,
    privacy,
    media: media || undefined,
  };

  if (author?._id) {
    postPayload.author = author._id;
  }

  const post = await Post.create(postPayload);

  return toPostResponse(post, author);
};

const getAuthorIdFromPost = (post) => {
  if (post?.author?._id) {
    return post.author._id.toString();
  }

  const rawUserId = String(post?.userId || "").trim();
  if (/^[a-f\d]{24}$/i.test(rawUserId)) {
    return rawUserId;
  }

  return "";
};

const getFriendIdSet = async (viewerUserId) => {
  const friendships = await Friendship.find({
    $or: [{ userA: viewerUserId }, { userB: viewerUserId }],
  }).select("userA userB");

  const friendIds = new Set();
  friendships.forEach((row) => {
    const friendId = row.userA.equals(viewerUserId) ? row.userB.toString() : row.userA.toString();
    friendIds.add(friendId);
  });

  return friendIds;
};

const buildVisibilityMap = (settingsRows = []) => {
  const visibilityByUserId = new Map();
  settingsRows.forEach((settingsRow) => {
    if (!settingsRow?.userId) {
      return;
    }

    const visibility = settingsRow?.privacy?.accountVisibility === "private" ? "private" : "public";
    visibilityByUserId.set(settingsRow.userId.toString(), visibility);
  });

  return visibilityByUserId;
};

const canViewerSeePost = ({
  post,
  viewerUserId,
  friendIdSet,
  blockedUserIdSet,
  blockedByUserIdSet,
  visibilityByUserId,
}) => {
  const authorId = getAuthorIdFromPost(post);
  const isOwner = Boolean(viewerUserId && authorId && viewerUserId === authorId);
  if (isOwner) {
    return true;
  }

  if (authorId && (blockedUserIdSet.has(authorId) || blockedByUserIdSet.has(authorId))) {
    return false;
  }

  const accountVisibility = authorId ? visibilityByUserId.get(authorId) || "public" : "public";
  const isFriend = authorId ? friendIdSet.has(authorId) : false;

  if (accountVisibility === "private" && !isFriend) {
    return false;
  }

  if (post.privacy === "private") {
    return false;
  }

  if (post.privacy === "friends") {
    return isFriend;
  }

  return true;
};

const getViewerContext = async (viewerFirebaseUid) => {
  if (!viewerFirebaseUid) {
    return {
      viewerUserId: "",
      friendIdSet: new Set(),
      blockedUserIdSet: new Set(),
      blockedByUserIdSet: new Set(),
    };
  }

  const viewer = await User.findOne({ firebaseUid: viewerFirebaseUid }).select("_id firebaseUid");
  if (!viewer?._id) {
    return {
      viewerUserId: "",
      friendIdSet: new Set(),
      blockedUserIdSet: new Set(),
      blockedByUserIdSet: new Set(),
    };
  }

  const [friendIdSet, viewerSettings, blockedBySettingsRows] = await Promise.all([
    getFriendIdSet(viewer._id),
    UserSettings.findOne({ userId: viewer._id }).select("blockedAccounts"),
    UserSettings.find({
      $or: [{ "blockedAccounts.userId": viewer._id }, { "blockedAccounts.firebaseUid": viewer.firebaseUid }],
    }).select("userId"),
  ]);

  const blockedUserIdSet = new Set(
    (viewerSettings?.blockedAccounts || [])
      .map((entry) => entry?.userId?.toString())
      .filter(Boolean),
  );

  const blockedByUserIdSet = new Set(
    blockedBySettingsRows
      .map((entry) => entry?.userId?.toString())
      .filter((entry) => entry && entry !== viewer._id.toString()),
  );

  return {
    viewerUserId: viewer._id.toString(),
    friendIdSet,
    blockedUserIdSet,
    blockedByUserIdSet,
  };
};

export const getFeed = async ({ cursor, limit = 10, viewerFirebaseUid = "" }) => {
  const safeLimitRaw = Number(limit);
  const safeLimit = Number.isFinite(safeLimitRaw) ? Math.min(Math.max(Math.floor(safeLimitRaw), 1), 25) : 10;
  const pageChunkSize = Math.max(safeLimit * 4, 40);
  const maxScanRounds = 8;
  const viewerContext = await getViewerContext(viewerFirebaseUid);

  let scanCursor = cursor || null;
  let scanRounds = 0;
  const collectedPosts = [];
  let exhausted = false;

  while (collectedPosts.length < safeLimit && scanRounds < maxScanRounds) {
    const query = {
      isActive: true,
      ...buildCursorQuery(scanCursor),
    };

    const batch = await Post.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(pageChunkSize)
      .populate("author");

    if (batch.length === 0) {
      exhausted = true;
      break;
    }

    const authorIds = Array.from(
      new Set(
        batch
          .map((entry) => getAuthorIdFromPost(entry))
          .filter((entry) => /^[a-f\d]{24}$/i.test(entry)),
      ),
    );
    const authorObjectIds = authorIds.map((entry) => entry);
    const settingsRows = authorObjectIds.length
      ? await UserSettings.find({ userId: { $in: authorObjectIds } }).select("userId privacy.accountVisibility")
      : [];
    const visibilityByUserId = buildVisibilityMap(settingsRows);

    batch.forEach((post) => {
      if (collectedPosts.length >= safeLimit) {
        return;
      }

      if (
        canViewerSeePost({
          post,
          viewerUserId: viewerContext.viewerUserId,
          friendIdSet: viewerContext.friendIdSet,
          blockedUserIdSet: viewerContext.blockedUserIdSet,
          blockedByUserIdSet: viewerContext.blockedByUserIdSet,
          visibilityByUserId,
        })
      ) {
        collectedPosts.push(post);
      }
    });

    const lastScannedPost = batch[batch.length - 1];
    scanCursor = `${lastScannedPost.createdAt.toISOString()}_${lastScannedPost._id}`;
    scanRounds += 1;

    if (batch.length < pageChunkSize) {
      exhausted = true;
      break;
    }
  }

  const results = collectedPosts.slice(0, safeLimit);
  const nextCursor = exhausted || results.length === 0
    ? null
    : `${results[results.length - 1].createdAt.toISOString()}_${results[results.length - 1]._id}`;
  let bookmarkedPostIds = new Set();
  let likedPostIds = new Set();
  if (viewerFirebaseUid) {
    const user = await User.findOne({ firebaseUid: viewerFirebaseUid });
    if (user) {
      const postIds = results.map(p => p._id);
      const bookmarks = await Bookmark.find({ userId: user._id, postId: { $in: postIds } }).select("postId");
      bookmarkedPostIds = new Set(bookmarks.map(b => b.postId.toString()));

      const likes = await Like.find({ userId: user._id, targetType: "post", targetId: { $in: postIds } }).select("targetId");
      likedPostIds = new Set(likes.map(l => l.targetId.toString()));
    }
  }

  return {
    posts: results.map((p) => {
      const response = toPostResponse(p, p.author);
      response.isBookmarked = bookmarkedPostIds.has(response.id);
      response.isLiked = likedPostIds.has(response.id);
      return response;
    }),
    nextCursor,
  };
};

export const toggleSavePost = async (firebaseUid, postId) => {
  const author = await User.findOne({ firebaseUid });
  
  if (!author) {
    throw new Error("User not found.");
  }

  const existingBookmark = await Bookmark.findOne({ userId: author._id, postId });

  if (existingBookmark) {
    await Bookmark.findByIdAndDelete(existingBookmark._id);
    const post = await Post.findByIdAndUpdate(postId, { $inc: { savesCount: -1 } }, { new: true });
    return {
      isBookmarked: false,
      action: "unsaved",
      savesCount: post?.savesCount || 0,
    };
  } else {
    await Bookmark.create({ userId: author._id, postId });
    const post = await Post.findByIdAndUpdate(postId, { $inc: { savesCount: 1 } }, { new: true });
    return {
      isBookmarked: true,
      action: "saved",
      savesCount: post?.savesCount || 0,
    };
  }
};

export const getPostsCollection = async ({
  authorId = "",
  cursor = null,
  limit = DEFAULT_RESULTS_LIMIT,
  location = "",
  postId = "",
  tag = "",
} = {}) => {
  const resolvedLimit = Math.min(parsePositiveInteger(limit, DEFAULT_RESULTS_LIMIT), MAX_RESULTS_LIMIT);
  const query = await buildPostListingQuery({
    authorId,
    location,
    tag,
  });
  const result = await getPostListingPage({
    cursor,
    limit: resolvedLimit,
    postId,
    query,
  });

  return {
    posts: result.posts.map((post) => toPostResponse(post, post.author)),
    nextCursor: result.nextCursor,
  };
};
