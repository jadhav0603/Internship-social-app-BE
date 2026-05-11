import { Router } from "express";
import {
  blockAuthenticatedUserAccount,
  changeAuthenticatedUserPassword,
  getAuthenticatedUserBlockedAccounts,
  getAuthenticatedUserBlockSuggestions,
  getAuthenticatedUserSettings,
  getAuthenticatedUserTimeManagement,
  logoutAuthenticatedUser,
  syncAuthenticatedUserTimeUsageSnapshot,
  syncAuthenticatedUserTimeUsageSession,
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
settingsRouter.put("/password", changeAuthenticatedUserPassword);
settingsRouter.post("/logout", logoutAuthenticatedUser);

export default settingsRouter;
