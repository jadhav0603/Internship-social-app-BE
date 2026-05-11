import {
  createPost,
  getPostsByFirebaseUid,
  getPostsCollection,
  getFeed,
  toggleSavePost,
} from "../services/postService.js";

const getAuthenticatedUid = (req) =>
  req.user?.uid || req.authUser?.uid || "";

export const createAuthenticatedPost = async (req, res) => {
  try {
    const post = await createPost(getAuthenticatedUid(req), req.body);

    return res.status(201).json({
      success: true,
      data: post,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to create post.",
    });
  }
};

export const getAuthenticatedPosts = async (req, res) => {
  try {
    const posts = await getPostsByFirebaseUid(
      getAuthenticatedUid(req),
    );

    return res.status(200).json({
      success: true,
      data: posts,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to load posts.",
    });
  }
};

export const getFilteredPosts = async (req, res) => {
  try {
    const data = await getPostsCollection({
      authorId: req.query.authorId,
      cursor: req.query.cursor || null,
      limit: req.query.limit,
      location: req.query.location,
      postId: req.query.postId,
      tag: req.query.tag,
    });

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to load posts.",
    });
  }
};

export const getFeedPosts = async (req, res) => {
  try {
    const cursor = req.query.cursor || null;
    const limit = parseInt(req.query.limit, 10) || 10;

    const data = await getFeed({
      cursor,
      limit,
      viewerFirebaseUid: getAuthenticatedUid(req),
    });

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to fetch feed.",
    });
  }
};

export const toggleSavePostController = async (req, res) => {
  try {
    const result = await toggleSavePost(
      getAuthenticatedUid(req),
      req.params.postId,
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to toggle post save.",
    });
  }
};
