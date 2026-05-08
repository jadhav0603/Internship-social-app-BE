import { createPost, getPostsByFirebaseUid } from "../services/postService.js";

const getAuthenticatedUid = (req) => req.user?.uid || req.authUser?.uid || "";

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
    const posts = await getPostsByFirebaseUid(getAuthenticatedUid(req));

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
