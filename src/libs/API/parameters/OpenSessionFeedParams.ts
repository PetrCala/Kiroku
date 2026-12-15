/**
 * Params for one page of friends' sessions (`GET /v1/feed?limit=&before=`),
 * newest first. Whose friends is the signed-in user's token to say.
 */
type OpenSessionFeedParams = {
  /** Page size, 1 to 50. */
  limit: number;

  /** The opaque `nextCursor` of the previous page. Omitted for the newest page. */
  before?: string;
};

export default OpenSessionFeedParams;
