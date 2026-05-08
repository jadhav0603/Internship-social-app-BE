import Comment from "../models/commentModel.js";

const USER_SELECT = "displayName email photoURL firebaseUid emailVerified";

const COMMENT_POPULATION = [
  {
    path: "userId",
    select: USER_SELECT,
  },
  {
    path: "mentionedUserIds",
    select: USER_SELECT,
  },
  {
    path: "parentId",
    select: "userId text isDeleted isHidden createdAt",
    populate: {
      path: "userId",
      select: USER_SELECT,
    },
  },
];

const applyCommentPopulation = (query) =>
  COMMENT_POPULATION.reduce((currentQuery, population) => currentQuery.populate(population), query);

export const createCommentDocument = async (payload) => {
  const comment = await Comment.create(payload);
  return applyCommentPopulation(Comment.findById(comment._id));
};

export const findCommentById = (commentId) => applyCommentPopulation(Comment.findById(commentId));

export const countComments = (filters) => Comment.countDocuments(filters);

export const listComments = ({ filters, sort, skip, limit }) =>
  applyCommentPopulation(Comment.find(filters).sort(sort).skip(skip).limit(limit));

export const saveCommentDocument = async (comment) => {
  await comment.save();
  await comment.populate(COMMENT_POPULATION);
  return comment;
};
