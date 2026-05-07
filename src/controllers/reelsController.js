import Post from "../models/postModel.js";
import Like from "../models/likeModel.js";
import Comment from "../models/commentModel.js";
import Follow from "../models/followModel.js";
import User from "../models/userModel.js";

export const getReelsFeed = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const reels = await Post.find({
      $or: [{ postType: "reel" }, { mediaType: "video" }],
      isActive: true,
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

    const reelsWithMetadata = await Promise.all(
      reels.map(async (reel) => {
        const reelId = reel._id;

        const [isLiked, isFollowing] = await Promise.all([
          currentUser
            ? Like.exists({ post: reelId, user: currentUser._id })
            : Promise.resolve(false),
          currentUser && reel.author?._id
            ? Follow.exists({ follower: currentUser._id, following: reel.author._id })
            : Promise.resolve(false),
        ]);

        return {
          ...reel,
          id: reelId.toString(),
          mediaUrl: reel.mediaUrl || reel.media?.secureUrl || "",
          thumbnailUrl: reel.media?.thumbnailUrl || "",
          author: reel.author
            ? {
                ...reel.author,
                id: reel.author._id?.toString(),
              }
            : null,
          isLiked: !!isLiked,
          isFollowing: !!isFollowing,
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
    const { caption, mediaUrl, mediaType, media, location } = req.body;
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
      mediaType: mediaType || "video",
      media,
      postType: "reel",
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
  try {
    const { id } = req.params;
    const firebaseUid = req.authUser.uid;

    const [user, post] = await Promise.all([
      User.findOne({ firebaseUid }),
      Post.findById(id),
    ]);

    if (!user || !post) {
      return res.status(404).json({ success: false, message: "User or Reel not found." });
    }

    const existingLike = await Like.findOne({ post: post._id, user: user._id });

    if (existingLike) {
      await Like.findByIdAndDelete(existingLike._id);
      post.likesCount = Math.max(0, post.likesCount - 1);
    } else {
      await Like.create({ post: post._id, user: user._id, firebaseUid });
      post.likesCount += 1;
    }

    await post.save();

    return res.status(200).json({
      success: true,
      data: {
        likesCount: post.likesCount,
        isLiked: !existingLike,
      },
    });
  } catch (error) {
    console.error("[likeReel] Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to like reel.",
    });
  }
};

export const commentOnReel = async (req, res) => {
  try {
    const { id } = req.params;
    const { text } = req.body;
    const firebaseUid = req.authUser.uid;

    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: "Comment text is required." });
    }

    const [user, post] = await Promise.all([
      User.findOne({ firebaseUid }),
      Post.findById(id),
    ]);

    if (!user || !post) {
      return res.status(404).json({ success: false, message: "User or Reel not found." });
    }

    const comment = await Comment.create({
      post: post._id,
      user: user._id,
      firebaseUid,
      text: text.trim(),
    });

    post.commentsCount += 1;
    await post.save();

    return res.status(201).json({
      success: true,
      data: comment,
    });
  } catch (error) {
    console.error("[commentOnReel] Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to comment on reel.",
    });
  }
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
    const firebaseUid = req.authUser.uid;

    if (!followingId) {
      return res.status(400).json({ success: false, message: "followingId is required." });
    }

    const [follower, following] = await Promise.all([
      User.findOne({ firebaseUid }),
      User.findById(followingId),
    ]);

    if (!follower || !following) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const existingFollow = await Follow.findOne({
      follower: follower._id,
      following: following._id,
    });

    if (existingFollow) {
      await Follow.findByIdAndDelete(existingFollow._id);
    } else {
      await Follow.create({
        follower: follower._id,
        following: following._id,
      });
    }

    return res.status(200).json({
      success: true,
      isFollowing: !existingFollow,
    });
  } catch (error) {
    console.error("[followUserFromReel] Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to follow user.",
    });
  }
};
