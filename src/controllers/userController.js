// @ts-check
// ─────────────────────────────────────────────
//  User Controller — Mention Search
// ─────────────────────────────────────────────
import User from "../models/userModel.js";

/**
 * GET /api/users/mention-search?q=<query>&limit=<limit>
 * Lightweight endpoint for @mention autocomplete in comments.
 * Returns a minimal list of users matching the query.
 * Requires Firebase auth (attached by middleware as req.currentUser).
 */
export const mentionSearchController = async (req, res) => {
  try {
    const raw = String(req.query.q || "").trim();
    const limit = Math.min(parseInt(String(req.query.limit || "8"), 10) || 8, 20);

    const currentUserId = req.currentUser?._id?.toString();
    const baseQuery = currentUserId ? {_id: {$ne: req.currentUser._id}} : {};
    const query = raw
      ? {
          ...baseQuery,
          $or: [
            {displayName: new RegExp(raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")},
            {email: new RegExp(raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")},
          ],
        }
      : baseQuery;

    const users = await User.find(query)
      .select("_id displayName email photoURL profileImage googlePhotoURL")
      .sort(raw ? {displayName: 1, createdAt: -1} : {lastLoginAt: -1, createdAt: -1})
      .limit(limit)
      .lean();

    const results = users
      .map((u) => ({
        id: u._id.toString(),
        displayName: u.displayName || u.email?.split("@")[0] || "User",
        photoURL: u.profileImage || u.googlePhotoURL || u.photoURL || null,
      }));

    return res.status(200).json({ success: true, data: results });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error?.message || "Failed to search users.",
    });
  }
};
