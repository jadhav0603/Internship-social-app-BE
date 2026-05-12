import { Router } from "express";
import {
  createFriendRequest,
  listFriends,
  listIncomingFriendRequests,
  listOutgoingFriendRequests,
  listSuggestedUsers,
  listUserDirectory,
  searchFriendUsers,
  updateFriendRequestStatus,
} from "../controllers/friendController.js";
import { requireFirebaseAuth } from "../middlewares/authMiddleware.js";

const friendRouter = Router();

friendRouter.use(requireFirebaseAuth);

friendRouter.post("/requests", createFriendRequest);
friendRouter.patch("/requests/:requestId", updateFriendRequestStatus);
friendRouter.get("/requests/incoming", listIncomingFriendRequests);
friendRouter.get("/requests/outgoing", listOutgoingFriendRequests);
friendRouter.get("/directory", listUserDirectory);
friendRouter.get("/list-friends", listFriends);
friendRouter.get("/suggestions", listSuggestedUsers);
friendRouter.get("/search-friend", searchFriendUsers);

export default friendRouter;
