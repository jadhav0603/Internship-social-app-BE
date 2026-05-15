import mongoose from "mongoose";
import Post from "../models/postModel.js";
import Friendship from "../models/friendshipModel.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";
import Bookmark from "../models/bookmarkModel.js";
import Like from "../models/reactionModel.js";
import env from "../config/env.js";
import { AppError, toObjectId } from "../utils/errors.js";

const MAX_CAPTION_LENGTH = 500;
const MAX_LOCATION_LENGTH = 120;
const DEFAULT_RESULTS_LIMIT = 10;
const MAX_RESULTS_LIMIT = 25;
const SUPPORTED_RESOURCE_TYPES = new Set(["image", "video"]);
const SUPPORTED_POST_TYPES = new Set(["text", "image", "video"]);
const SUPPORTED_PRIVACY_VALUES = new Set(["public", "friends", "private"]);
const DEFAULT_TEXT_POST_STYLE = {
  backgroundColor: "#2F3642",
  textColor: "#F8FAFC",
  fontStyle: "normal",
  fontWeight: "400",
  fontSize: 22,
};
const HEX_COLOR_PATTERN = /^#([0-9a-f]{6})$/i;
const SUPPORTED_TEXT_FONT_STYLES = new Set(["normal", "italic"]);
const SUPPORTED_TEXT_FONT_WEIGHTS = new Set(["400", "500", "600", "700"]);

const normalizeText = (value = "") => String(value).trim();
const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizeHashtag = (value = "") => {
  const normalizedValue = normalizeText(value).replace(/^#+/, "").toLowerCase();

  if (!normalizedValue) {
    return "";
  }

  return `#${normalizedValue.replace(/[^a-z0-9_]+/g, "")}`;
};

const parsePositiveInteger = (value, fallback) => {
  const parsedValue = Number.parseInt(value, 10);

  if (!Number.isFinite(parsedValue) || parsedValue < 1) {
    return fallback;
  }

  return parsedValue;
};

const extractHashtagsFromCaption = (caption = "") =>
  Array.from(new Set((caption.match(/#[a-z0-9_]+/gi) || []).map(normalizeHashtag).filter(Boolean)));

const normalizeHashtags = (hashtags = [], caption = "") => {
  const sourceHashtags = Array.isArray(hashtags) ? hashtags : [];
  const normalizedHashtags = sourceHashtags
    .map(normalizeHashtag)
    .filter(Boolean);

  return Array.from(new Set([...normalizedHashtags, ...extractHashtagsFromCaption(caption)]));
};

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

const normalizeHexColor = (value = "", fallback = "") => {
  const color = normalizeText(value);

  if (!color) {
    return fallback;
  }

  if (!HEX_COLOR_PATTERN.test(color)) {
    throw new Error("Text post colors must use 6-digit hex values.");
  }

  return color.toUpperCase();
};

const coerceHexColor = (value = "", fallback = "") => {
  const color = normalizeText(value).toUpperCase();
  return HEX_COLOR_PATTERN.test(color) ? color : fallback;
};

const normalizeTextPostStyle = (textStyle = null) => {
  if (!textStyle || typeof textStyle !== "object") {
    return DEFAULT_TEXT_POST_STYLE;
  }

  const fontStyle = normalizeText(textStyle.fontStyle) || DEFAULT_TEXT_POST_STYLE.fontStyle;
  const fontWeight = normalizeText(textStyle.fontWeight) || DEFAULT_TEXT_POST_STYLE.fontWeight;

  if (!SUPPORTED_TEXT_FONT_STYLES.has(fontStyle)) {
    throw new Error("Text post font style must be normal or italic.");
  }

  if (!SUPPORTED_TEXT_FONT_WEIGHTS.has(fontWeight)) {
    throw new Error("Text post font weight must be 400, 500, 600, or 700.");
  }

  const rawFontSize = Number(textStyle.fontSize);
  const fontSize =
    Number.isFinite(rawFontSize) && rawFontSize >= 14 && rawFontSize <= 36
      ? rawFontSize
      : DEFAULT_TEXT_POST_STYLE.fontSize;

  return {
    backgroundColor: normalizeHexColor(
      textStyle.backgroundColor,
      DEFAULT_TEXT_POST_STYLE.backgroundColor,
    ),
    textColor: normalizeHexColor(
      textStyle.textColor,
      DEFAULT_TEXT_POST_STYLE.textColor,
    ),
    fontStyle,
    fontWeight,
    fontSize,
  };
};

const getPostTypeLabel = (postType = "") =>
  postType ? `${postType.charAt(0).toUpperCase()}${postType.slice(1)}` : "Post";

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

const inferStoredPostType = (post = {}) => {
  const explicitPostType = normalizeText(post.postType);

  if (SUPPORTED_POST_TYPES.has(explicitPostType)) {
    return explicitPostType;
  }

  if (post.media?.resourceType && SUPPORTED_RESOURCE_TYPES.has(post.media.resourceType)) {
    return post.media.resourceType;
  }

  const fallbackMediaType = normalizeText(post.mediaType);

  if (SUPPORTED_RESOURCE_TYPES.has(fallbackMediaType)) {
    return fallbackMediaType;
  }

  return "text";
};

const normalizePostType = (value = "", media = null) => {
  const postType = normalizeText(value);

  if (!postType) {
    return media?.resourceType || "text";
  }

  if (!SUPPORTED_POST_TYPES.has(postType)) {
    throw new Error("postType must be text, image, or video.");
  }

  if (postType !== "text" && media?.resourceType && media.resourceType !== postType) {
    throw new Error("postType must match media.resourceType.");
  }

  if (postType === "text" && media) {
    throw new Error("Text posts cannot include media.");
  }

  return postType;
};

const buildCursorQuery = (cursor) => {
  const normalizedCursor = normalizeText(cursor);

  if (!normalizedCursor) {
    return null;
  }

  const [cursorTime, cursorId] = normalizedCursor.split("_");

  if (!cursorTime || !cursorId) {
    return null;
  }

  const createdAt = new Date(cursorTime);

  if (Number.isNaN(createdAt.getTime())) {
    return null;
  }

  return {
    $or: [
      { createdAt: { $lt: createdAt } },
      {
        createdAt,
        _id: { $lt: cursorId },
      },
    ],
  };
};

const buildNextCursor = (posts, hasMore) => {
  if (!hasMore || posts.length === 0) {
    return null;
  }

  const lastPost = posts[posts.length - 1];
  return `${lastPost.createdAt.toISOString()}_${lastPost._id}`;
};

const buildPostListingQuery = async ({ authorId, location, tag }) => {
  const query = {
    isActive: { $ne: false },
  };
  const normalizedAuthorId = normalizeText(authorId);
  const normalizedLocation = normalizeText(location);
  const normalizedTag = normalizeHashtag(tag);

  if (normalizedAuthorId) {
    const authorFilters = [{ userId: normalizedAuthorId }, { firebaseUid: normalizedAuthorId }];

    if (mongoose.Types.ObjectId.isValid(normalizedAuthorId)) {
      authorFilters.push({ author: normalizedAuthorId });

      const author = await User.findById(normalizedAuthorId).select({ firebaseUid: 1 }).lean();

      if (author?.firebaseUid) {
        authorFilters.push({ firebaseUid: author.firebaseUid });
      }
    }

    query.$or = authorFilters;
  }

  if (normalizedTag) {
    query.hashtags = normalizedTag;
  }

  if (normalizedLocation) {
    query.location = new RegExp(`^${escapeRegex(normalizedLocation)}$`, "i");
  }

  return query;
};

const getSelectedPostForListing = async (postId, query) => {
  const normalizedPostId = normalizeText(postId);

  if (!normalizedPostId || !mongoose.Types.ObjectId.isValid(normalizedPostId)) {
    return null;
  }

  return Post.findOne({
    ...query,
    _id: normalizedPostId,
  }).populate("author");
};

const getPostListingPage = async ({
  cursor,
  limit,
  postId,
  query,
}) => {
  const cursorQuery = buildCursorQuery(cursor);
  const baseQuery = cursorQuery
    ? {
        $and: [query, cursorQuery],
      }
    : query;

  if (cursorQuery) {
    const records = await Post.find(baseQuery)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate("author");
    const hasMore = records.length > limit;
    const results = hasMore ? records.slice(0, limit) : records;

    return {
      posts: results,
      nextCursor: buildNextCursor(results, hasMore),
    };
  }

  const selectedPost = await getSelectedPostForListing(postId, query);
  const remainingLimit = selectedPost ? Math.max(limit - 1, 0) : limit;
  const listingQuery = selectedPost
    ? {
        ...query,
        _id: { $ne: selectedPost._id },
      }
    : query;
  const records = await Post.find(listingQuery)
    .sort({ createdAt: -1, _id: -1 })
    .limit(remainingLimit + 1)
    .populate("author");
  const hasMore = records.length > remainingLimit;
  const nextRecords = hasMore ? records.slice(0, remainingLimit) : records;
  const results = selectedPost ? [selectedPost, ...nextRecords] : nextRecords;

  return {
    posts: results,
    nextCursor: buildNextCursor(nextRecords, hasMore),
  };
};

const toPostResponse = (post, user) => {
  const hasMediaObject = Boolean(post.media?.resourceType && post.media?.secureUrl);
  const postType = inferStoredPostType(post);
  const fallbackMediaType = normalizeText(post.mediaType);
  const fallbackMediaUrl = normalizeText(post.mediaUrl);
  const resolvedMediaType = hasMediaObject ? post.media.resourceType : fallbackMediaType;
  const resolvedMediaUrl = hasMediaObject ? post.media.secureUrl : fallbackMediaUrl;
  const resolvedPublicId = hasMediaObject
    ? post.media.publicId
    : extractCloudinaryPublicId(fallbackMediaUrl);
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
    postType,
    location: post.location,
    hashtags: Array.isArray(post.hashtags) ? post.hashtags : [],
    imageUrl: mediaPreviewUrl,
    mediaUrl: resolvedMediaUrl || undefined,
    mediaType: resolvedMediaType || undefined,
    thumbnailUrl: mediaPreviewUrl,
    caption: post.caption,
    textStyle:
      postType === "text"
        ? {
            backgroundColor: coerceHexColor(
              post.textStyle?.backgroundColor,
              DEFAULT_TEXT_POST_STYLE.backgroundColor,
            ),
            textColor: coerceHexColor(
              post.textStyle?.textColor,
              DEFAULT_TEXT_POST_STYLE.textColor,
            ),
            fontStyle: SUPPORTED_TEXT_FONT_STYLES.has(post.textStyle?.fontStyle)
              ? post.textStyle.fontStyle
              : DEFAULT_TEXT_POST_STYLE.fontStyle,
            fontWeight: SUPPORTED_TEXT_FONT_WEIGHTS.has(post.textStyle?.fontWeight)
              ? post.textStyle.fontWeight
              : DEFAULT_TEXT_POST_STYLE.fontWeight,
            fontSize:
              Number.isFinite(post.textStyle?.fontSize) && post.textStyle.fontSize >= 14
                ? post.textStyle.fontSize
                : DEFAULT_TEXT_POST_STYLE.fontSize,
          }
        : undefined,
    media:
      resolvedMediaType && resolvedMediaUrl
        ? {
            resourceType: resolvedMediaType,
            secureUrl: resolvedMediaUrl,
            publicId: resolvedPublicId,
            thumbnailUrl: hasMediaObject
              ? post.media.thumbnailUrl
              : resolvedMediaType === "video"
                ? getVideoThumbnailUrl(resolvedPublicId)
                : resolvedMediaUrl,
            format: hasMediaObject ? post.media.format : "",
            width: hasMediaObject ? post.media.width : 0,
            height: hasMediaObject ? post.media.height : 0,
            duration: hasMediaObject ? post.media.duration : 0,
            bytes: hasMediaObject ? post.media.bytes : 0,
          }
        : undefined,
    likesCount: post.likesCount,
    commentsCount: post.commentsCount,
    savesCount: post.savesCount ?? 0,
    sharesCount: post.sharesCount,
    isLiked: false,
    isBookmarked: false,
    isActive: post.isActive !== false,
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

  let bookmarkedPostIds = new Set();
  let likedPostIds = new Set();
  if (author?._id) {
    const postIds = posts.map(p => p._id);
    const bookmarks = await Bookmark.find({ userId: author._id, postId: { $in: postIds } }).select("postId");
    bookmarkedPostIds = new Set(bookmarks.map(b => b.postId.toString()));

    const likes = await Like.find({ userId: author._id, targetType: "post", targetId: { $in: postIds } }).select("targetId");
    likedPostIds = new Set(likes.map(l => l.targetId.toString()));
  }

  return posts.map((post) => {
    const response = toPostResponse(post, author);
    response.isBookmarked = bookmarkedPostIds.has(response.id);
    response.isLiked = likedPostIds.has(response.id);
    return response;
  });
};

export const createPost = async (firebaseUid, payload = {}) => {
  const author = await User.findOne({ firebaseUid });

  const caption = normalizeText(payload.caption);
  const location = normalizeText(payload.location);
  const privacy = normalizePrivacy(payload.privacy);
  const mediaUrl = normalizeText(payload.mediaUrl);
  const mediaType = normalizeText(payload.mediaType);
  const hashtags = normalizeHashtags(payload.hashtags, caption);
  const media =
    payload.media || mediaUrl
      ? normalizeMedia(payload.media, mediaUrl, mediaType)
      : null;
  const postType = normalizePostType(payload.postType, media);
  const textStyle =
    postType === "text"
      ? normalizeTextPostStyle(payload.textStyle)
      : null;
  const normalizedMediaUrl = media?.secureUrl || mediaUrl;
  const normalizedMediaType = media?.resourceType || mediaType;

  if (!caption && !media) {
    throw new Error("Caption or media is required.");
  }

  if (postType !== "text" && !media) {
    throw new Error(`${getPostTypeLabel(postType)} posts must include media.`);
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
    postType,
    hashtags,
    mediaUrl: media?.secureUrl || "",
    mediaType: media?.resourceType || undefined,
    privacy,
    media: media || undefined,
    textStyle: textStyle || undefined,
  };

  if (author?._id) {
    postPayload.author = author._id;
  }

  const post = await Post.create(postPayload);

  return toPostResponse(post, author);
};

export const softDeletePost = async (firebaseUid, postId) => {
  const normalizedPostId = normalizeText(postId);

  if (!mongoose.Types.ObjectId.isValid(normalizedPostId)) {
    throw new Error("A valid post id is required.");
  }

  const author = await User.findOne({ firebaseUid }).select("_id firebaseUid");
  const ownershipFilters = [{ firebaseUid }, { userId: firebaseUid }];

  if (author?._id) {
    ownershipFilters.push({ author: author._id });
    ownershipFilters.push({ userId: author._id.toString() });
  }

  const post = await Post.findOneAndUpdate(
    {
      _id: normalizedPostId,
      isActive: true,
      $or: ownershipFilters,
    },
    {
      $set: {
        isActive: false,
      },
    },
    {
      new: true,
    },
  );

  if (!post) {
    throw new Error("Post not found or you do not have permission to delete it.");
  }

  return {
    id: post._id.toString(),
    isActive: false,
  };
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

const getAuthorFirebaseUidFromPost = (post) => {
  const authorFirebaseUid = normalizeText(post?.author?.firebaseUid);
  if (authorFirebaseUid) {
    return authorFirebaseUid;
  }

  return normalizeText(post?.firebaseUid);
};

const isPostByFavouriteAuthor = ({
  post,
  favouriteUserIdSet,
  favouriteFirebaseUidSet,
}) => {
  const authorId = getAuthorIdFromPost(post);
  const authorFirebaseUid = getAuthorFirebaseUidFromPost(post);

  return Boolean(
    (authorId && favouriteUserIdSet.has(authorId)) ||
      (authorFirebaseUid && favouriteFirebaseUidSet.has(authorFirebaseUid)),
  );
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

const buildSinglePostVisibilityContext = async ({ post, viewerFirebaseUid = "" }) => {
  const authorId = getAuthorIdFromPost(post);
  const authorFirebaseUid = getAuthorFirebaseUidFromPost(post);
  const authorObjectId =
    authorId && mongoose.Types.ObjectId.isValid(authorId)
      ? new mongoose.Types.ObjectId(authorId)
      : null;
  const normalizedViewerFirebaseUid = normalizeText(viewerFirebaseUid);
  const viewer = normalizedViewerFirebaseUid
    ? await User.findOne({ firebaseUid: normalizedViewerFirebaseUid }).select("_id firebaseUid")
    : null;
  const viewerUserId = viewer?._id?.toString() || "";
  const visibilityByUserId = new Map();

  let isFriend = false;
  let viewerBlocksAuthor = false;
  let authorBlocksViewer = false;

  if (authorObjectId) {
    const [authorSettings, friendship, blockedByViewer, blockedByAuthor] = await Promise.all([
      UserSettings.findOne({ userId: authorObjectId }).select("privacy.accountVisibility"),
      viewer?._id
        ? Friendship.exists({
            $or: [
              { userA: viewer._id, userB: authorObjectId },
              { userA: authorObjectId, userB: viewer._id },
            ],
          })
        : null,
      viewer?._id
        ? UserSettings.exists({
            userId: viewer._id,
            $or: [
              { "blockedAccounts.userId": authorObjectId },
              { "blockedAccounts.firebaseUid": authorFirebaseUid },
            ],
          })
        : null,
      viewer?._id
        ? UserSettings.exists({
            userId: authorObjectId,
            $or: [
              { "blockedAccounts.userId": viewer._id },
              { "blockedAccounts.firebaseUid": normalizeText(viewer.firebaseUid) },
            ],
          })
        : null,
    ]);

    if (authorSettings?.privacy?.accountVisibility === "private") {
      visibilityByUserId.set(authorId, "private");
    }

    isFriend = Boolean(friendship);
    viewerBlocksAuthor = Boolean(blockedByViewer);
    authorBlocksViewer = Boolean(blockedByAuthor);
  }

  return {
    viewerUserId,
    viewerFirebaseUid: normalizeText(viewer?.firebaseUid || normalizedViewerFirebaseUid),
    friendIdSet: new Set(isFriend && authorId ? [authorId] : []),
    blockedUserIdSet: new Set(viewerBlocksAuthor && authorId ? [authorId] : []),
    blockedFirebaseUidSet: new Set(viewerBlocksAuthor && authorFirebaseUid ? [authorFirebaseUid] : []),
    blockedByUserIdSet: new Set(authorBlocksViewer && authorId ? [authorId] : []),
    blockedByFirebaseUidSet: new Set(authorBlocksViewer && authorFirebaseUid ? [authorFirebaseUid] : []),
    visibilityByUserId,
  };
};

const canViewerSeePost = ({
  post,
  viewerUserId,
  viewerFirebaseUid,
  friendIdSet,
  blockedUserIdSet,
  blockedFirebaseUidSet,
  blockedByUserIdSet,
  blockedByFirebaseUidSet,
  visibilityByUserId,
}) => {
  const authorId = getAuthorIdFromPost(post);
  const authorFirebaseUid = getAuthorFirebaseUidFromPost(post);
  const isOwner = Boolean(
    (viewerUserId && authorId && viewerUserId === authorId) ||
      (viewerFirebaseUid && authorFirebaseUid && viewerFirebaseUid === authorFirebaseUid),
  );
  if (isOwner) {
    return true;
  }

  const isBlockedById = Boolean(
    authorId && (blockedUserIdSet.has(authorId) || blockedByUserIdSet.has(authorId)),
  );
  const isBlockedByFirebaseUid = Boolean(
    authorFirebaseUid &&
      (blockedFirebaseUidSet.has(authorFirebaseUid) ||
        blockedByFirebaseUidSet.has(authorFirebaseUid)),
  );

  if (isBlockedById || isBlockedByFirebaseUid) {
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
      viewerFirebaseUid: "",
      friendIdSet: new Set(),
      blockedUserIdSet: new Set(),
      blockedFirebaseUidSet: new Set(),
      blockedByUserIdSet: new Set(),
      blockedByFirebaseUidSet: new Set(),
      favouriteUserIdSet: new Set(),
      favouriteFirebaseUidSet: new Set(),
    };
  }

  const viewer = await User.findOne({ firebaseUid: viewerFirebaseUid }).select("_id firebaseUid");
  if (!viewer?._id) {
    return {
      viewerUserId: "",
      viewerFirebaseUid: "",
      friendIdSet: new Set(),
      blockedUserIdSet: new Set(),
      blockedFirebaseUidSet: new Set(),
      blockedByUserIdSet: new Set(),
      blockedByFirebaseUidSet: new Set(),
      favouriteUserIdSet: new Set(),
      favouriteFirebaseUidSet: new Set(),
    };
  }

  const [friendIdSet, viewerSettings, blockedBySettingsRows] = await Promise.all([
    getFriendIdSet(viewer._id),
    UserSettings.findOne({ userId: viewer._id }).select("blockedAccounts favouriteAccounts"),
    UserSettings.find({
      $or: [{ "blockedAccounts.userId": viewer._id }, { "blockedAccounts.firebaseUid": viewer.firebaseUid }],
    }).select("userId"),
  ]);

  const blockedUserIdSet = new Set(
    (viewerSettings?.blockedAccounts || [])
      .map((entry) => entry?.userId?.toString())
      .filter(Boolean),
  );
  const blockedFirebaseUidSet = new Set(
    (viewerSettings?.blockedAccounts || [])
      .map((entry) => normalizeText(entry?.firebaseUid))
      .filter(Boolean),
  );

  const blockedByUserIdSet = new Set(
    blockedBySettingsRows
      .map((entry) => entry?.userId?.toString())
      .filter((entry) => entry && entry !== viewer._id.toString()),
  );
  const blockingUserIds = Array.from(blockedByUserIdSet);
  const blockingUsers = blockingUserIds.length
    ? await User.find({ _id: { $in: blockingUserIds } }).select("firebaseUid")
    : [];
  const blockedByFirebaseUidSet = new Set(
    blockingUsers
      .map((entry) => normalizeText(entry?.firebaseUid))
      .filter(Boolean),
  );
  const favouriteUserIdSet = new Set(
    (viewerSettings?.favouriteAccounts || [])
      .map((entry) => entry?.userId?.toString())
      .filter(Boolean),
  );
  const favouriteFirebaseUidSet = new Set(
    (viewerSettings?.favouriteAccounts || [])
      .map((entry) => normalizeText(entry?.firebaseUid))
      .filter(Boolean),
  );

  return {
    viewerUserId: viewer._id.toString(),
    viewerFirebaseUid: normalizeText(viewer.firebaseUid),
    friendIdSet,
    blockedUserIdSet,
    blockedFirebaseUidSet,
    blockedByUserIdSet,
    blockedByFirebaseUidSet,
    favouriteUserIdSet,
    favouriteFirebaseUidSet,
  };
};

export const getFeed = async ({ cursor, limit = 10, viewerFirebaseUid = "", firebaseUid = "" }) => {
  const safeLimitRaw = Number(limit);
  const safeLimit = Number.isFinite(safeLimitRaw) ? Math.min(Math.max(Math.floor(safeLimitRaw), 1), 25) : 10;
  const pageChunkSize = Math.max(safeLimit * 4, 40);
  const maxScanRounds = 8;
  const viewerContext = await getViewerContext(viewerFirebaseUid);

  let scanCursor = cursor || null;
  let scanRounds = 0;
  const collectedPosts = [];
  let exhausted = false;

  while (collectedPosts.length <= safeLimit && scanRounds < maxScanRounds) {
    const query = {
      isActive: { $ne: false },
      ...(buildCursorQuery(scanCursor) || {}),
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

    const visibleBatch = batch.filter((post) =>
      canViewerSeePost({
        post,
        viewerUserId: viewerContext.viewerUserId,
        viewerFirebaseUid: viewerContext.viewerFirebaseUid,
        friendIdSet: viewerContext.friendIdSet,
        blockedUserIdSet: viewerContext.blockedUserIdSet,
        blockedFirebaseUidSet: viewerContext.blockedFirebaseUidSet,
        blockedByUserIdSet: viewerContext.blockedByUserIdSet,
        blockedByFirebaseUidSet: viewerContext.blockedByFirebaseUidSet,
        visibilityByUserId,
      }),
    );

    visibleBatch.sort((left, right) => {
      const leftFavourite = isPostByFavouriteAuthor({
        post: left,
        favouriteUserIdSet: viewerContext.favouriteUserIdSet,
        favouriteFirebaseUidSet: viewerContext.favouriteFirebaseUidSet,
      });
      const rightFavourite = isPostByFavouriteAuthor({
        post: right,
        favouriteUserIdSet: viewerContext.favouriteUserIdSet,
        favouriteFirebaseUidSet: viewerContext.favouriteFirebaseUidSet,
      });

      if (leftFavourite !== rightFavourite) {
        return leftFavourite ? -1 : 1;
      }

      const leftTime = new Date(left.createdAt).getTime();
      const rightTime = new Date(right.createdAt).getTime();
      if (leftTime !== rightTime) {
        return rightTime - leftTime;
      }

      return String(right._id).localeCompare(String(left._id));
    });

    visibleBatch.forEach((post) => {
      if (collectedPosts.length <= safeLimit) {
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

  const hasExtra = collectedPosts.length > safeLimit;
  const results = hasExtra ? collectedPosts.slice(0, safeLimit) : collectedPosts;
  const nextCursor = hasExtra
    ? `${results[results.length - 1].createdAt.toISOString()}_${results[results.length - 1]._id}`
    : null;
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

export const getSharedPostById = async ({ postId, viewerFirebaseUid = "" } = {}) => {
  const normalizedPostId = toObjectId(postId, "postId");
  const post = await Post.findById(normalizedPostId).populate("author");

  if (!post) {
    throw new AppError("This shared post could not be found.", 404, "SHARED_POST_NOT_FOUND");
  }

  if (post.isActive === false) {
    throw new AppError("This shared post is no longer available.", 404, "SHARED_POST_DELETED");
  }

  const visibilityContext = await buildSinglePostVisibilityContext({
    post,
    viewerFirebaseUid,
  });

  const canAccessPost = canViewerSeePost({
    post,
    viewerUserId: visibilityContext.viewerUserId,
    viewerFirebaseUid: visibilityContext.viewerFirebaseUid,
    friendIdSet: visibilityContext.friendIdSet,
    blockedUserIdSet: visibilityContext.blockedUserIdSet,
    blockedFirebaseUidSet: visibilityContext.blockedFirebaseUidSet,
    blockedByUserIdSet: visibilityContext.blockedByUserIdSet,
    blockedByFirebaseUidSet: visibilityContext.blockedByFirebaseUidSet,
    visibilityByUserId: visibilityContext.visibilityByUserId,
  });

  if (!canAccessPost) {
    throw new AppError(
      "This shared post is private or unavailable.",
      403,
      "SHARED_POST_UNAVAILABLE",
    );
  }

  const response = toPostResponse(post, post.author);

  if (visibilityContext.viewerUserId) {
    const [isBookmarked, isLiked] = await Promise.all([
      Bookmark.exists({
        userId: visibilityContext.viewerUserId,
        postId: post._id,
      }),
      Like.exists({
        userId: visibilityContext.viewerUserId,
        targetType: "post",
        targetId: post._id,
      }),
    ]);

    response.isBookmarked = Boolean(isBookmarked);
    response.isLiked = Boolean(isLiked);
  }

  return response;
};

export const getPostsCollection = async ({
  authorId = "",
  cursor = null,
  limit = DEFAULT_RESULTS_LIMIT,
  location = "",
  postId = "",
  tag = "",
  viewerFirebaseUid = "",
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
  let bookmarkedPostIds = new Set();
  let likedPostIds = new Set();

  if (viewerFirebaseUid) {
    const user = await User.findOne({ firebaseUid: viewerFirebaseUid });

    if (user) {
      const postIds = result.posts.map(post => post._id);
      const [bookmarks, likes] = await Promise.all([
        Bookmark.find({ userId: user._id, postId: { $in: postIds } }).select("postId"),
        Like.find({ userId: user._id, targetType: "post", targetId: { $in: postIds } }).select("targetId"),
      ]);

      bookmarkedPostIds = new Set(bookmarks.map(bookmark => bookmark.postId.toString()));
      likedPostIds = new Set(likes.map(like => like.targetId.toString()));
    }
  }

  return {
    posts: result.posts.map((post) => {
      const response = toPostResponse(post, post.author);
      response.isBookmarked = bookmarkedPostIds.has(response.id);
      response.isLiked = likedPostIds.has(response.id);
      return response;
    }),
    nextCursor: result.nextCursor,
  };
};
