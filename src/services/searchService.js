// @ts-check

import Post from "../models/postModel.js";
import RecentSearch from "../models/recentSearchModel.js";
import TrendingSearch from "../models/trendingSearchModel.js";
import User from "../models/userModel.js";
import mongoose from "mongoose";

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;
const DEFAULT_TRENDING_LIMIT = 10;
const MAX_TRENDING_LIMIT = 20;
const MIN_QUERY_LENGTH = 2;
const MAX_KEYWORD_LENGTH = 100;
const RECENT_SEARCH_LIMIT = 10;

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

const ensureDatabaseReady = () => {
  if (mongoose.connection.readyState !== 1) {
    throw new SearchServiceError(
      "Database is unavailable right now. Please verify MongoDB connectivity and try again.",
      503,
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

const buildSearchableTextExpression = (fields) => ({
  $trim: {
    input: {
      $reduce: {
        input: fields,
        initialValue: "",
        in: {
          $concat: [
            "$$value",
            {
              $cond: [{ $eq: ["$$value", ""] }, "", " "],
            },
            "$$this",
          ],
        },
      },
    },
  },
});

const createRegexMatchExpression = (fieldName, regex) => ({
  $regexMatch: {
    input: `$${fieldName}`,
    regex,
  },
});

const createRegexScoreExpression = (fieldName, regex, weight) => ({
  $cond: [createRegexMatchExpression(fieldName, regex), weight, 0],
});

const buildUserSearchPipeline = ({ keyword, page, limit }) => {
  const skip = (page - 1) * limit;
  const patterns = buildTokenPatterns(keyword);

  return [
    {
      $addFields: {
        _displayNameValue: { $ifNull: ["$displayName", ""] },
        _bioValue: { $ifNull: ["$bio", ""] },
        _emailValue: { $ifNull: ["$email", ""] },
      },
    },
    {
      $addFields: {
        _searchableText: buildSearchableTextExpression([
          "$_displayNameValue",
          "$_bioValue",
          "$_emailValue",
        ]),
      },
    },
    {
      $match: {
        firebaseUid: { $exists: true, $ne: "" },
        ...(patterns.tokenRegexes.length
          ? {
              $and: patterns.tokenRegexes.map((regex) => ({
                _searchableText: regex,
              })),
            }
          : {}),
      },
    },
    {
      $addFields: {
        searchScore: {
          $add: [
            createRegexScoreExpression("_displayNameValue", patterns.combinedExactRegex, 120),
            createRegexScoreExpression("_displayNameValue", patterns.combinedPrefixRegex, 90),
            createRegexScoreExpression("_displayNameValue", patterns.combinedContainsRegex, 70),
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
        displayName: 1,
        bio: 1,
        photoURL: 1,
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
      $addFields: {
        _searchableText: buildSearchableTextExpression([
          "$_captionValue",
          "$_locationValue",
          "$_hashtagsValue",
        ]),
      },
    },
    {
      $match: {
        isActive: true,
        ...(patterns.tokenRegexes.length
          ? {
              $and: patterns.tokenRegexes.map((regex) => ({
                _searchableText: regex,
              })),
            }
          : {}),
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

const mapUserSearchResult = (user) => ({
  _id: user._id.toString(),
  displayName: user.displayName || "",
  bio: user.bio || "",
  photoURL: user.photoURL || "",
});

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

const buildTagResults = (keyword, posts) => {
  const keywordRegex = new RegExp(escapeRegex(keyword), "i");
  const tagsMap = new Map();

  posts.forEach((post) => {
    const postHashtags = Array.isArray(post.hashtags) && post.hashtags.length
      ? post.hashtags
      : extractHashtagsFromCaption(post.caption);

    postHashtags.forEach((hashtag) => {
      const normalizedHashtag = String(hashtag).trim().toLowerCase();

      if (!normalizedHashtag || !keywordRegex.test(normalizedHashtag)) {
        return;
      }

      const currentTag = tagsMap.get(normalizedHashtag) || {
        _id: normalizedHashtag,
        tag: normalizedHashtag.startsWith("#") ? normalizedHashtag : `#${normalizedHashtag}`,
        postsCount: 0,
      };

      currentTag.postsCount += 1;
      tagsMap.set(normalizedHashtag, currentTag);
    });
  });

  return Array.from(tagsMap.values())
    .sort((left, right) => right.postsCount - left.postsCount || left.tag.localeCompare(right.tag))
    .slice(0, 10);
};

const runUserSearch = async (keyword, page, limit) => {
  const records = await User.aggregate(buildUserSearchPipeline({ keyword, page, limit }));
  const hasMore = records.length > limit;

  return {
    items: records.slice(0, limit).map(mapUserSearchResult),
    hasMore,
  };
};

const runPostSearch = async (keyword, page, limit) => {
  const records = await Post.aggregate(buildPostSearchPipeline({ keyword, page, limit }));
  const limitedRecords = records.slice(0, limit).map(mapPostSearchResult);
  const hasMore = records.length > limit;

  return {
    items: limitedRecords,
    tags: buildTagResults(keyword, limitedRecords),
    hasMore,
  };
};

const findUserRecordByFirebaseUid = async (firebaseUid) => {
  if (!firebaseUid) {
    return null;
  }

  return User.findOne({ firebaseUid }).select({ _id: 1 }).lean();
};

const trimRecentSearches = async (userId) => {
  const staleSearches = await RecentSearch.find({ userId })
    .sort({ searchedAt: -1, _id: -1 })
    .skip(RECENT_SEARCH_LIMIT)
    .select({ _id: 1 })
    .lean();

  if (!staleSearches.length) {
    return;
  }

  await RecentSearch.deleteMany({
    _id: {
      $in: staleSearches.map((search) => search._id),
    },
  });
};

const upsertRecentSearch = async (userId, keyword, normalizedKeyword) => {
  await RecentSearch.findOneAndUpdate(
    {
      userId,
      normalizedKeyword,
    },
    {
      $set: {
        keyword,
        searchedAt: new Date(),
      },
      $setOnInsert: {
        userId,
        normalizedKeyword,
      },
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    },
  );

  await trimRecentSearches(userId);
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

const persistSearchMetadata = async (firebaseUid, keyword) => {
  const normalizedKeyword = toKeywordKey(keyword);

  const [userRecord] = await Promise.all([
    findUserRecordByFirebaseUid(firebaseUid),
    incrementTrendingKeyword(keyword, normalizedKeyword),
  ]);

  if (!userRecord?._id) {
    console.log("[search] Skipping recent search persistence because no authenticated user was found.");
    return;
  }

  await upsertRecentSearch(userRecord._id, keyword, normalizedKeyword);
  console.log("[search] Recent search saved.", {
    userId: userRecord._id.toString(),
    keyword,
  });
};

export const searchContent = async (params = {}, authFirebaseUid = "") => {
  ensureDatabaseReady();
  const { keyword, page, limit, persistRecent } = resolveSearchOptions(params);

  console.log("[search] Executing search.", {
    keyword,
    page,
    limit,
    persistRecent,
    isAuthenticated: Boolean(authFirebaseUid),
  });

  const [usersResult, postsResult] = await Promise.all([
    runUserSearch(keyword, page, limit),
    runPostSearch(keyword, page, limit),
  ]);

  if (persistRecent) {
    try {
      await persistSearchMetadata(authFirebaseUid, keyword);
    } catch (error) {
      console.error("Failed to persist search metadata:", error);
    }
  }

  const response = {
    success: true,
    query: keyword,
    users: usersResult.items,
    posts: postsResult.items,
    tags: postsResult.tags,
    pagination: buildPagination(page, limit, usersResult.hasMore || postsResult.hasMore),
  };

  console.log("[search] Search response summary.", {
    keyword,
    usersCount: response.users.length,
    postsCount: response.posts.length,
    tagsCount: response.tags.length,
    hasMore: response.pagination.hasMore,
  });

  return response;
};

export const getRecentSearches = async (firebaseUid) => {
  ensureDatabaseReady();
  const userRecord = await findUserRecordByFirebaseUid(firebaseUid);

  if (!userRecord?._id) {
    console.log("[search] No recent searches found because user profile is missing.");
    return [];
  }

  const records = await RecentSearch.find({ userId: userRecord._id })
    .sort({ searchedAt: -1, _id: -1 })
    .limit(RECENT_SEARCH_LIMIT)
    .select({
      _id: 0,
      keyword: 1,
      searchedAt: 1,
    })
    .lean();

  console.log("[search] Loaded recent searches.", {
    userId: userRecord._id.toString(),
    count: records.length,
  });

  return records.map((record) => ({
    keyword: record.keyword,
    searchedAt: record.searchedAt,
  }));
};

export const clearRecentSearches = async (firebaseUid) => {
  ensureDatabaseReady();
  const userRecord = await findUserRecordByFirebaseUid(firebaseUid);

  if (!userRecord?._id) {
    return {
      deletedCount: 0,
    };
  }

  const result = await RecentSearch.deleteMany({ userId: userRecord._id });

  console.log("[search] Cleared recent searches.", {
    userId: userRecord._id.toString(),
    deletedCount: result.deletedCount || 0,
  });

  return {
    deletedCount: result.deletedCount || 0,
  };
};

export const getTrendingSearches = async (params = {}) => {
  ensureDatabaseReady();
  const { limit } = resolveTrendingOptions(params);

  const records = await TrendingSearch.find({})
    .sort({ count: -1, updatedAt: -1 })
    .limit(limit)
    .select({
      _id: 0,
      keyword: 1,
      count: 1,
    })
    .lean();

  console.log("[search] Loaded trending searches.", {
    count: records.length,
    limit,
  });

  return records.map((record) => ({
    keyword: record.keyword,
    count: record.count,
  }));
};
