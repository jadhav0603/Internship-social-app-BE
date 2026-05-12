import Post from "../models/postModel.js";
import Bookmark from "../models/bookmarkModel.js";
import FriendRequest from "../models/friendRequestModel.js";
import Friendship from "../models/friendshipModel.js";
import User from "../models/userModel.js";
import { sendFriendRequest, serviceErrorToResponse } from "../services/friendService.js";
import { buildLikeSummaryMap } from "../repositories/reactionRepository.js";
import env from "../config/env.js";

const normalizeText = (value = "") => String(value ?? "").trim();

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
  const pathSegments = assetPath.split("/");
  let firstPublicIdSegment = 0;

  while (
    firstPublicIdSegment < pathSegments.length &&
    !/^v\d+$/.test(pathSegments[firstPublicIdSegment]) &&
    (pathSegments[firstPublicIdSegment].includes(",") ||
      /^[a-z]+_[^/]+$/.test(pathSegments[firstPublicIdSegment]))
  ) {
    firstPublicIdSegment += 1;
  }

  const withoutTransform = pathSegments.slice(firstPublicIdSegment).join("/");
  const withoutVersion = withoutTransform.replace(/^v\d+\//, "");
  const cleanPath = withoutVersion.split("?")[0];

  return cleanPath.replace(/\.[^/.]+$/, "");
};

const getPlayableVideoUrl = (reel = {}) => {
  const storedUrl = normalizeText(reel.media?.secureUrl || reel.mediaUrl);
  const publicId = normalizeText(reel.media?.publicId) || extractCloudinaryPublicId(storedUrl);

  if (!env.cloudinaryCloudName || !publicId) {
    return storedUrl;
  }

  return `https://res.cloudinary.com/${env.cloudinaryCloudName}/video/upload/vc_h264,q_auto:good/${publicId}.mp4`;
};

export const getReelsFeed = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const reels = await Post.find({
      isActive: { $ne: false },
      $or: [
        { postType: "video" },
        { "media.resourceType": "video" },
        { mediaType: "video" },
      ],
    })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("author", "displayName photoURL firebaseUid")
      .lean(); // use .lean() for performance

    // Resolve current user once
    let currentUser = null;
    try {
      currentUser = await User.findOne({ firebaseUid: req.authUser.uid }).lean();
    } catch (_) {}

    const currentUserBookmarkPostIds = currentUser?._id
      ? new Set(
          (
            await Bookmark.find({
              userId: currentUser._id,
              postId: { $in: reels.map((reel) => reel._id) },
            }).select("postId")
          ).map((bookmark) => bookmark.postId.toString()),
        )
      : new Set();
    const likeSummaryMap = await buildLikeSummaryMap({
      targetType: "post",
      targetIds: reels.map((reel) => reel._id),
      currentUserId: currentUser?._id || null,
    });

    const reelsWithMetadata = await Promise.all(
      reels.map(async (reel) => {
        const reelId = reel._id;

        const authorId = reel.author?._id;
        const existingConnection = currentUser && authorId
          ? await Promise.all([
              FriendRequest.exists({
                senderId: currentUser._id,
                receiverId: authorId,
                status: "pending",
              }),
              Friendship.exists({
                $or: [
                  { userA: currentUser._id, userB: authorId },
                  { userA: authorId, userB: currentUser._id },
                ],
              }),
            ])
          : [false, false];
        const isFollowing = !!existingConnection[0] || !!existingConnection[1];
        const savesCount = await Bookmark.countDocuments({ postId: reelId });
        const isBookmarked = currentUserBookmarkPostIds.has(reelId.toString());
        const likeSummary = likeSummaryMap[reelId.toString()] || {
          total: Number(reel.likesCount) || 0,
          likedByCurrentUser: false,
        };
        const isLiked = !!likeSummary.likedByCurrentUser;
        const likesCount = typeof likeSummary.total === "number" ? likeSummary.total : Number(reel.likesCount) || 0;

        return {
          ...reel,
          id: reelId.toString(),
          mediaUrl: getPlayableVideoUrl(reel),
          mediaType: reel.media?.resourceType || reel.mediaType || "video",
          thumbnailUrl: reel.media?.thumbnailUrl || "",
          author: reel.author
            ? {
                ...reel.author,
                id: reel.author._id?.toString(),
              }
            : null,
          isLiked,
          likesCount,
          likeSummary,
          isFollowing: !!isFollowing,
          isBookmarked,
          savesCount,
        };
      })
    );

    return res.status(200).json({
      success: true,
      data: reelsWithMetadata,
      pagination: {
        page,
        limit,
        hasMore: reels.length === limit,
      },
    });
  } catch (error) {
    console.error("[getReelsFeed] Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to fetch reels feed.",
    });
  }
};

export const uploadReel = async (req, res) => {
  try {
    const { caption, mediaUrl, media, location } = req.body;
    const firebaseUid = req.authUser.uid;

    const author = await User.findOne({ firebaseUid });
    if (!author) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const reel = await Post.create({
      author: author._id,
      userId: firebaseUid,
      firebaseUid,
      caption,
      location,
      mediaUrl,
      media,
      postType: "video",
    });

    return res.status(201).json({
      success: true,
      data: reel,
    });
  } catch (error) {
    console.error("[uploadReel] Error:", error);
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to upload reel.",
    });
  }
};

export const likeReel = async (req, res) => {
  // Dummy response for UI functionality as Like model is removed
  return res.status(200).json({
    success: true,
    data: { isLiked: true },
  });
};

export const commentOnReel = async (req, res) => {
  // Dummy response for UI functionality as Comment model is removed
  return res.status(201).json({
    success: true,
    data: { text: req.body.text },
  });
};

export const shareReel = async (req, res) => {
  try {
    const { id } = req.params;
    const post = await Post.findById(id);

    if (!post) {
      return res.status(404).json({ success: false, message: "Reel not found." });
    }

    post.sharesCount += 1;
    await post.save();

    return res.status(200).json({
      success: true,
      data: { sharesCount: post.sharesCount },
    });
  } catch (error) {
    console.error("[shareReel] Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to share reel.",
    });
  }
};

export const followUserFromReel = async (req, res) => {
  try {
    const { followingId } = req.body;

    if (!followingId) {
      return res.status(400).json({ success: false, message: "followingId is required." });
    }

    const result = await sendFriendRequest(req.authUser.uid, followingId);

    return res.status(result.statusCode).json({
      success: true,
      isFollowing: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    console.error("[followUserFromReel] Error:", error);
    const failure = serviceErrorToResponse(error);

    if (
      failure.statusCode === 409 &&
      ["Friend request is already pending.", "Users are already friends."].includes(failure.message)
    ) {
      return res.status(200).json({
        success: true,
        isFollowing: true,
        message: failure.message,
      });
    }

    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};
