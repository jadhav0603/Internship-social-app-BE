import { Router } from "express";
import {
  blockAuthenticatedUserAccount,
  changeAuthenticatedUserPassword,
  getAuthenticatedUserBlockedAccounts,
  getAuthenticatedUserBlockSuggestions,
  getAuthenticatedUserFavouriteAccounts,
  getAuthenticatedUserFavouriteSuggestions,
  getAuthenticatedUserSettings,
  getAuthenticatedUserTimeManagement,
  logoutAuthenticatedUser,
  favouriteAuthenticatedUserAccount,
  syncAuthenticatedUserTimeUsageSnapshot,
  syncAuthenticatedUserTimeUsageSession,
  unfavouriteAuthenticatedUserAccount,
  unblockAuthenticatedUserAccount,
  updateAuthenticatedUserNotificationSettings,
  updateAuthenticatedUserPreferenceSettings,
  updateAuthenticatedUserPrivacySettings,
  updateAuthenticatedUserProfileSettings,
  updateAuthenticatedUserTimeManagementSettings,
} from "../controllers/settingsController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const settingsRouter = Router();

settingsRouter.use(requireFirebaseAuth);

settingsRouter.get("/me", getAuthenticatedUserSettings);
settingsRouter.put("/profile", updateAuthenticatedUserProfileSettings);
settingsRouter.put("/privacy", updateAuthenticatedUserPrivacySettings);
settingsRouter.put("/preferences", updateAuthenticatedUserPreferenceSettings);
settingsRouter.put("/notifications", updateAuthenticatedUserNotificationSettings);
settingsRouter.get("/time-management", getAuthenticatedUserTimeManagement);
settingsRouter.put("/time-management", updateAuthenticatedUserTimeManagementSettings);
settingsRouter.post("/time-management/usage", syncAuthenticatedUserTimeUsageSession);
settingsRouter.post("/time-management/usage/snapshot", syncAuthenticatedUserTimeUsageSnapshot);
settingsRouter.get("/blocked", getAuthenticatedUserBlockedAccounts);
settingsRouter.get("/blocked/suggestions", getAuthenticatedUserBlockSuggestions);
settingsRouter.post("/blocked", blockAuthenticatedUserAccount);
settingsRouter.delete("/blocked/:blockedAccountId", unblockAuthenticatedUserAccount);
settingsRouter.get("/favourites", getAuthenticatedUserFavouriteAccounts);
settingsRouter.get("/favourites/suggestions", getAuthenticatedUserFavouriteSuggestions);
settingsRouter.post("/favourites", favouriteAuthenticatedUserAccount);
settingsRouter.delete("/favourites/:favouriteAccountId", unfavouriteAuthenticatedUserAccount);
settingsRouter.get("/favorites", getAuthenticatedUserFavouriteAccounts);
settingsRouter.get("/favorites/suggestions", getAuthenticatedUserFavouriteSuggestions);
settingsRouter.post("/favorites", favouriteAuthenticatedUserAccount);
settingsRouter.delete("/favorites/:favouriteAccountId", unfavouriteAuthenticatedUserAccount);
settingsRouter.put("/password", changeAuthenticatedUserPassword);
settingsRouter.post("/logout", logoutAuthenticatedUser);

export default settingsRouter;
