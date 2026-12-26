/** Params for `POST /v1/friends/suggestions/dismiss`. */
type DismissFriendSuggestionParams = {
  /** Who shouldn't be suggested any more. */
  userId: string;
};

export default DismissFriendSuggestionParams;
