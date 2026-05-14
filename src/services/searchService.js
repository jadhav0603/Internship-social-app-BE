import { ensureDatabaseConnection } from "../config/database.js";
import Post from "../models/postModel.js";
import TrendingSearch from "../models/trendingSearchModel.js";
import User from "../models/userModel.js";
import UserSettings from "../models/userSettingsModel.js";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;
const DEFAULT_TRENDING_LIMIT = 10;
const MAX_TRENDING_LIMIT = 20;
const MIN_QUERY_LENGTH = 2;
const MAX_KEYWORD_LENGTH = 100;
const USER_SETTINGS_COLLECTION = UserSettings.collection.name;

class SearchServiceError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "SearchServiceError";
    this.statusCode = statusCode;
  }
}

const normalizeKeyword = (value = "") => String(value ?? "").trim().replace(/\s+/g, " ");

const toKeywordKey = (value = "") => normalizeKeyword(value).toLowerCase();

const parsePositiveInteger = (value, fallback) => {
  const parsedValue = Number.parseInt(value, 10);

  if (!Number.isFinite(parsedValue) || parsedValue < 1) {
    return fallback;
  }

  return parsedValue;
};

const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const extractHashtagsFromCaption = (caption = "") =>
  Array.from(
    new Set(
      String(caption)
        .match(/#[a-z0-9_]+/gi)?.map((item) => item.toLowerCase()) || [],
    ),
  );

const buildPagination = (page, limit, hasMore) => ({
  page,
  limit,
  hasMore,
});

const getSearchCacheKey = ({ keyword, page, limit }) =>
  `${keyword.toLowerCase()}::${page}::${limit}`;

const getCachedValue = (cache, key) => {
  const cached = cache.get(key);

  if (!cached || cached.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return cached.value;
};

const setCachedValue = (cache, key, value, ttlMs) => {
  cache.set(key, {
    expiresAt: Date.now() + ttlMs,
    value,
  });
};

const validateKeyword = (keyword) => {
  if (!keyword) {
    throw new SearchServiceError("Search query is required.", 400);
  }

  if (keyword.length < MIN_QUERY_LENGTH) {
    throw new SearchServiceError(
      `Search query must be at least ${MIN_QUERY_LENGTH} characters long.`,
      400,
    );
  }

  if (keyword.length > MAX_KEYWORD_LENGTH) {
    throw new SearchServiceError(
      `Search query cannot exceed ${MAX_KEYWORD_LENGTH} characters.`,
      400,
    );
  }
};

const resolveSearchOptions = (params = {}) => {
  const page = parsePositiveInteger(params.page, DEFAULT_PAGE);
  const limit = Math.min(parsePositiveInteger(params.limit, DEFAULT_LIMIT), MAX_LIMIT);
  const keyword = normalizeKeyword(params.q);
  const persistRecent =
    params.persistRecent === true ||
    params.persistRecent === "true" ||
    params.persistRecent === 1 ||
    params.persistRecent === "1";

  validateKeyword(keyword);

  return {
    keyword,
    page,
    limit,
    persistRecent,
  };
};

const resolveTrendingOptions = (params = {}) => ({
  limit: Math.min(parsePositiveInteger(params.limit, DEFAULT_TRENDING_LIMIT), MAX_TRENDING_LIMIT),
});

const buildTokenPatterns = (keyword) => {
  const tokens = normalizeKeyword(keyword).split(" ").filter(Boolean);
  const escapedKeyword = escapeRegex(keyword);

  return {
    tokens,
    tokenRegexes: tokens.map((token) => new RegExp(escapeRegex(token), "i")),
    combinedContainsRegex: new RegExp(escapedKeyword, "i"),
    combinedPrefixRegex: new RegExp(`^${escapedKeyword}`, "i"),
    combinedExactRegex: new RegExp(`^${escapedKeyword}$`, "i"),
  };
};

const createRegexMatchExpression = (fieldName, regex) => ({
  $regexMatch: {
    input: `$${fieldName}`,
    regex,
  },
});

const createRegexScoreExpression = (fieldName, regex, weight) => ({
  $cond: [createRegexMatchExpression(fieldName, regex), weight, 0],
});

const buildFieldTokenMatch = (fields, tokenRegexes) => {
  if (!tokenRegexes.length) {
    return {};
  }

  return {
    $and: tokenRegexes.map((regex) => ({
      $or: fields.map((field) => ({
        [field]: regex,
      })),
    })),
  };
};

const buildUserSearchPipeline = ({ keyword, page, limit }) => {
  const skip = (page - 1) * limit;
  const patterns = buildTokenPatterns(keyword);

  return [
    {
      $lookup: {
        from: USER_SETTINGS_COLLECTION,
        localField: "_id",
        foreignField: "userId",
        as: "_settings",
      },
    },
    {
      $addFields: {
        _displayNameValue: { $ifNull: ["$displayName", ""] },
        _bioValue: { $ifNull: ["$bio", ""] },
        _emailValue: { $ifNull: ["$email", ""] },
        _usernameValue: {
          $ifNull: [
            {
              $let: {
                vars: {
                  settings: { $arrayElemAt: ["$_settings", 0] },
                },
                in: "$$settings.profile.username",
              },
            },
            "",
          ],
        },
      },
    },
    {
      $match: {
        firebaseUid: { $exists: true, $ne: "" },
        ...buildFieldTokenMatch(
          ["displayName", "bio", "email", "_usernameValue"],
          patterns.tokenRegexes,
        ),
      },
    },
    {
      $addFields: {
        searchScore: {
          $add: [
            createRegexScoreExpression("_displayNameValue", patterns.combinedExactRegex, 120),
            createRegexScoreExpression("_displayNameValue", patterns.combinedPrefixRegex, 90),
            createRegexScoreExpression("_displayNameValue", patterns.combinedContainsRegex, 70),
            createRegexScoreExpression("_usernameValue", patterns.combinedExactRegex, 115),
            createRegexScoreExpression("_usernameValue", patterns.combinedPrefixRegex, 95),
            createRegexScoreExpression("_usernameValue", patterns.combinedContainsRegex, 75),
            createRegexScoreExpression("_bioValue", patterns.combinedContainsRegex, 40),
            createRegexScoreExpression("_emailValue", patterns.combinedContainsRegex, 35),
          ],
        },
      },
    },
    {
      $sort: {
        searchScore: -1,
        updatedAt: -1,
      },
    },
    { $skip: skip },
    { $limit: limit + 1 },
    {
      $project: {
        _id: 1,
        firebaseUid: 1,
        displayName: 1,
        bio: 1,
        profileImage: 1,
        photoURL: 1,
        googlePhotoURL: 1,
        username: "$_usernameValue",
      },
    },
  ];
};

const buildPostSearchPipeline = ({ keyword, page, limit }) => {
  const skip = (page - 1) * limit;
  const patterns = buildTokenPatterns(keyword);

  return [
    {
      $addFields: {
        _captionValue: { $ifNull: ["$caption", ""] },
        _locationValue: { $ifNull: ["$location", ""] },
        _hashtagsValue: {
          $trim: {
            input: {
              $reduce: {
                input: { $ifNull: ["$hashtags", []] },
                initialValue: "",
                in: { $concat: ["$$value", " ", "$$this"] },
              },
            },
          },
        },
      },
    },
    {
      $match: {
        isActive: true,
        ...buildFieldTokenMatch(
          ["caption", "location", "hashtags"],
          patterns.tokenRegexes,
        ),
      },
    },
    {
      $addFields: {
        searchScore: {
          $add: [
            createRegexScoreExpression("_captionValue", patterns.combinedExactRegex, 120),
            createRegexScoreExpression("_captionValue", patterns.combinedPrefixRegex, 95),
            createRegexScoreExpression("_captionValue", patterns.combinedContainsRegex, 75),
            createRegexScoreExpression("_locationValue", patterns.combinedPrefixRegex, 65),
            createRegexScoreExpression("_locationValue", patterns.combinedContainsRegex, 55),
            createRegexScoreExpression("_hashtagsValue", patterns.combinedPrefixRegex, 85),
            createRegexScoreExpression("_hashtagsValue", patterns.combinedContainsRegex, 70),
          ],
        },
      },
    },
    {
      $sort: {
        searchScore: -1,
        createdAt: -1,
      },
    },
    { $skip: skip },
    { $limit: limit + 1 },
    {
      $project: {
        _id: 1,
        caption: 1,
        location: 1,
        mediaUrl: 1,
        mediaType: 1,
        media: 1,
        hashtags: 1,
        likesCount: 1,
        commentsCount: 1,
        createdAt: 1,
      },
    },
  ];
};

const buildTagSearchPipeline = ({ keyword, limit }) => {
  const patterns = buildTokenPatterns(keyword);

  return [
    {
      $match: {
        isActive: true,
        hashtags: { $exists: true, $ne: [] },
        ...buildFieldTokenMatch(["hashtags"], patterns.tokenRegexes),
      },
    },
    { $unwind: "$hashtags" },
    {
      $match: {
        hashtags: patterns.combinedContainsRegex,
      },
    },
    {
      $group: {
        _id: { $toLower: "$hashtags" },
        postsCount: { $sum: 1 },
        tag: { $first: "$hashtags" },
      },
    },
    {
      $addFields: {
        searchScore: {
          $add: [
            {
              $cond: [
                {
                  $regexMatch: {
                    input: "$tag",
                    regex: patterns.combinedExactRegex,
                  },
                },
                120,
                0,
              ],
            },
            {
              $cond: [
                {
                  $regexMatch: {
                    input: "$tag",
                    regex: patterns.combinedPrefixRegex,
                  },
                },
                90,
                0,
              ],
            },
            {
              $cond: [
                {
                  $regexMatch: {
                    input: "$tag",
                    regex: patterns.combinedContainsRegex,
                  },
                },
                70,
                0,
              ],
            },
          ],
        },
      },
    },
    {
      $sort: {
        searchScore: -1,
        postsCount: -1,
        tag: 1,
      },
    },
    { $limit: Math.min(limit, 10) },
    {
      $project: {
        _id: 0,
        tag: 1,
        postsCount: 1,
      },
    },
  ];
};

const mapUserSearchResult = (user, authFirebaseUid = "") => {
  const normalizedAuthUid = String(authFirebaseUid || "").trim();
  const normalizedFirebaseUid = String(user.firebaseUid || "").trim();
  const isOwnProfile = Boolean(normalizedAuthUid) && normalizedFirebaseUid === normalizedAuthUid;

  return {
    _id: user._id.toString(),
    id: user._id.toString(),
    firebaseUid: user.firebaseUid || "",
    username: user.username || "",
    displayName: user.displayName || "",
    bio: user.bio || "",
    photoURL: user.profileImage || user.photoURL || user.googlePhotoURL || "",
    isOwnProfile,
    isCurrentUser: isOwnProfile,
  };
};

const mapPostSearchResult = (post) => ({
  _id: post._id.toString(),
  caption: post.caption || "",
  location: post.location || "",
  mediaUrl: post.mediaUrl || post.media?.secureUrl || "",
  mediaType: post.mediaType || post.media?.resourceType || undefined,
  hashtags: Array.isArray(post.hashtags) ? post.hashtags : extractHashtagsFromCaption(post.caption),
  likesCount: Number(post.likesCount) || 0,
  commentsCount: Number(post.commentsCount) || 0,
  createdAt: post.createdAt,
});

const mapTagSearchResult = (tag) => ({
  _id: String(tag.tag || "").trim().toLowerCase(),
  tag: String(tag.tag || "").trim().startsWith("#")
    ? String(tag.tag || "").trim().toLowerCase()
    : `#${String(tag.tag || "").trim().toLowerCase()}`,
  postsCount: Number(tag.postsCount) || 0,
});

const buildPlaceResults = (posts) => {
  const placesMap = new Map();

  posts.forEach((post, index) => {
    const locationName = String(post.location || "").trim();

    if (!locationName) {
      return;
    }

    const locationKey = locationName.toLowerCase();
    const existingPlace = placesMap.get(locationKey);

    if (existingPlace) {
      existingPlace.postsCount += 1;
      existingPlace.meta = `${existingPlace.postsCount} posts`;

      if (!existingPlace.thumbnailUrl && post.mediaUrl) {
        existingPlace.thumbnailUrl = post.mediaUrl;
      }

      return;
    }

    placesMap.set(locationKey, {
      _id: `place-${locationKey.replace(/[^a-z0-9]+/g, "-") || index + 1}`,
      name: locationName,
      meta: "1 post",
      vibe: String(post.caption || "").trim() || "Shared from this place",
      thumbnailUrl: post.mediaUrl || "",
      postsCount: 1,
    });
  });

  return Array.from(placesMap.values()).map(({ postsCount, ...place }) => place);
};

const runUserSearch = async (keyword, page, limit, authFirebaseUid = "") => {
  const records = await User.aggregate(buildUserSearchPipeline({ keyword, page, limit }));
  const hasMore = records.length > limit;

  return {
    items: records.slice(0, limit).map((user) => mapUserSearchResult(user, authFirebaseUid)),
    hasMore,
  };
};

const runPostSearch = async (keyword, page, limit) => {
  const records = await Post.aggregate(buildPostSearchPipeline({ keyword, page, limit }));
  const limitedRecords = records.slice(0, limit).map(mapPostSearchResult);
  const hasMore = records.length > limit;

  return {
    items: limitedRecords,
    hasMore,
  };
};

const runTagSearch = async (keyword, limit) => {
  const records = await Post.aggregate(buildTagSearchPipeline({ keyword, limit }));

  return records.map(mapTagSearchResult);
};

const incrementTrendingKeyword = async (keyword, normalizedKeyword) => {
  await TrendingSearch.findOneAndUpdate(
    {
      normalizedKeyword,
    },
    {
      $set: {
        keyword,
      },
      $inc: {
        count: 1,
      },
      $setOnInsert: {
        normalizedKeyword,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );
};

const trackConfirmedSearch = async (keyword) => {
  const normalizedKeyword = toKeywordKey(keyword);
  await incrementTrendingKeyword(keyword, normalizedKeyword);
};

export const searchContent = async (params = {}, authFirebaseUid = "") => {
  await ensureDatabaseConnection();
  const { keyword, page, limit, persistRecent } = resolveSearchOptions(params);
  void authFirebaseUid;
  const cacheKey = getSearchCacheKey({ keyword, page, limit });
  const cachedResult = getCachedValue(searchCache, cacheKey);

  if (cachedResult) {
    if (persistRecent) {
      trackConfirmedSearch(keyword).catch((error) => {
        console.error("Failed to update trending search metadata:", error);
      });
    }

    return cachedResult;
  }

  const [usersResult, postsResult, tagsResult] = await Promise.all([
    runUserSearch(keyword, page, limit, authFirebaseUid),
    runPostSearch(keyword, page, limit),
    runTagSearch(keyword, limit),
  ]);

  if (persistRecent) {
    try {
      await trackConfirmedSearch(keyword);
    } catch (error) {
      console.error("Failed to update trending search metadata:", error);
    }
  }

  const result = {
    success: true,
    query: keyword,
    data: {
      users: usersResult.items,
      posts: postsResult.items,
      hashtags: tagsResult,
      places: buildPlaceResults(postsResult.items),
    },
    pagination: buildPagination(page, limit, usersResult.hasMore || postsResult.hasMore),
  };

  setCachedValue(searchCache, cacheKey, result, SEARCH_CACHE_TTL_MS);

  return result;
};

export const getRecentSearches = async (firebaseUid) => {
  void firebaseUid;
  return [];
};

export const clearRecentSearches = async (firebaseUid) => {
  void firebaseUid;

  return {
    deletedCount: 0,
  };
};

export const getTrendingSearches = async (params = {}) => {
  await ensureDatabaseConnection();
  const { limit } = resolveTrendingOptions(params);

  if (trendingCache && trendingCache.limit >= limit && trendingCache.expiresAt > Date.now()) {
    return trendingCache.items.slice(0, limit);
  }

  const records = await TrendingSearch.find({})
    .sort({ count: -1, updatedAt: -1 })
    .limit(limit)
    .select({
      _id: 0,
      keyword: 1,
      count: 1,
    })
    .lean();

  const items = records.map((record) => ({
    keyword: record.keyword,
    count: record.count,
  }));

  trendingCache = {
    expiresAt: Date.now() + TRENDING_CACHE_TTL_MS,
    limit,
    items,
  };

  return items;
};
