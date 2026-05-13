import {
  getFriendList,
  getIncomingFriendRequests,
  getMutualFriends,
  getOutgoingFriendRequests,
  getSuggestedUsers,
  getUserDirectory,
  removeFriendship,
  respondToFriendRequest,
  cancelOutgoingFriendRequest,
  searchUsers,
  sendFriendRequest,
  serviceErrorToResponse,
} from "../services/friendService.js";

export const createFriendRequest = async (req, res) => {
  try {
    const result = await sendFriendRequest(req.authUser.uid, req.body?.receiverId);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const updateFriendRequestStatus = async (req, res) => {
  try {
    const result = await respondToFriendRequest(
      req.authUser.uid,
      req.params.requestId,
      req.body?.action,
    );

    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const deleteOutgoingFriendRequest = async (req, res) => {
  try {
    const result = await cancelOutgoingFriendRequest(
      req.authUser.uid,
      req.params.requestId,
    );

    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const listIncomingFriendRequests = async (req, res) => {
  try {
    const result = await getIncomingFriendRequests(req.authUser.uid, req.query?.page, req.query?.limit);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const listOutgoingFriendRequests = async (req, res) => {
  try {
    const result = await getOutgoingFriendRequests(req.authUser.uid, req.query?.page, req.query?.limit);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const listFriends = async (req, res) => {
  try {
    const result = await getFriendList(
      req.authUser.uid,
      req.query?.userId,
      req.query?.page,
      req.query?.limit,
      req.query?.q,
      req.query?.sort,
    );
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const listUserDirectory = async (req, res) => {
  try {
    const result = await getUserDirectory(req.authUser.uid, req.query?.page, req.query?.limit);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const listSuggestedUsers = async (req, res) => {
  try {
    const result = await getSuggestedUsers(req.authUser.uid, req.query?.page, req.query?.limit);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const searchFriendUsers = async (req, res) => {
  try {
    const result = await searchUsers(req.authUser.uid, req.query?.q, req.query?.page, req.query?.limit);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const unfriendUser = async (req, res) => {
  try {
    const result = await removeFriendship(req.authUser.uid, req.params.friendId);
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};

export const listMutualFriends = async (req, res) => {
  try {
    const result = await getMutualFriends(
      req.authUser.uid,
      req.params.targetUserId,
      req.query?.page,
      req.query?.limit,
      req.query?.q,
      req.query?.sort,
    );
    return res.status(result.statusCode).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    const failure = serviceErrorToResponse(error);
    return res.status(failure.statusCode).json({
      success: false,
      message: failure.message,
    });
  }
};
