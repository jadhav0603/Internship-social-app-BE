// @ts-check

import {
  clearRecentSearches,
  getRecentSearches,
  getTrendingSearches,
  searchContent,
} from "../services/searchService.js";

const getErrorStatusCode = (error) => error?.statusCode || 500;

const getErrorMessage = (error, fallbackMessage) => error?.message || fallbackMessage;

export const searchGlobalContent = async (req, res) => {
  try {
    const response = await searchContent(req.query, req.authUser?.uid || "");
    console.log("[search][controller] Sending search response.", response);

    return res.status(200).json(response);
  } catch (error) {
    return res.status(getErrorStatusCode(error)).json({
      success: false,
      message: getErrorMessage(error, "Failed to search content."),
    });
  }
};

export const getAuthenticatedRecentSearches = async (req, res) => {
  try {
    const recentSearches = await getRecentSearches(req.authUser.uid);

    return res.status(200).json({
      success: true,
      recentSearches,
    });
  } catch (error) {
    return res.status(getErrorStatusCode(error)).json({
      success: false,
      message: getErrorMessage(error, "Failed to fetch recent searches."),
    });
  }
};

export const clearAuthenticatedRecentSearches = async (req, res) => {
  try {
    const result = await clearRecentSearches(req.authUser.uid);

    return res.status(200).json({
      success: true,
      message: "Recent searches cleared successfully.",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    return res.status(getErrorStatusCode(error)).json({
      success: false,
      message: getErrorMessage(error, "Failed to clear recent searches."),
    });
  }
};

export const getTrendingSearchKeywords = async (req, res) => {
  try {
    const trendingSearches = await getTrendingSearches(req.query);

    return res.status(200).json({
      success: true,
      trendingSearches,
    });
  } catch (error) {
    return res.status(getErrorStatusCode(error)).json({
      success: false,
      message: getErrorMessage(error, "Failed to fetch trending searches."),
    });
  }
};
