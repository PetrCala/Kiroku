/**
 * Params for one page of friends' sessions
 * (`GET /v1/feed?limit=&before=&joined=`), newest first. Whose friends is the signed-in user's token to say.
 */
type OpenSessionFeedParams = {
  /** Page size, 1 to 50. */
  limit: number;

  /** The opaque `nextCursor` of the previous page. Omitted for the newest page. */
  before?: string;

  /**
   * Whether sessions had together are to say so (`FeedItem.joined_id`) and come
   * on one page. Sent only while joined sessions are on.
   */
  joined?: true;
};

export default OpenSessionFeedParams;
