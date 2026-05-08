// @ts-check

import { Router } from "express";
import {
  clearAuthenticatedRecentSearches,
  getAuthenticatedRecentSearches,
  getTrendingSearchKeywords,
  searchGlobalContent,
} from "../controllers/searchController.js";
import { optionalFirebaseAuth, requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const searchRouter = Router();

// Example:
// GET /api/search?q=travel&page=1&limit=10
// GET /api/search/recent
// DELETE /api/search/recent
// GET /api/search/trending?limit=10
searchRouter.get("/", optionalFirebaseAuth, searchGlobalContent);
searchRouter.get("/recent", requireFirebaseAuth, getAuthenticatedRecentSearches);
searchRouter.delete("/recent", requireFirebaseAuth, clearAuthenticatedRecentSearches);
searchRouter.get("/trending", getTrendingSearchKeywords);

export default searchRouter;
