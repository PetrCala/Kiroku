import type {GroupID} from '@src/types/onyx';

/** Params for `GET /v1/groups/:id/feed`. */
type OpenGroupFeedParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** How many sessions a page has, at most `CONST.SESSION_FEED_MAX_PAGE_SIZE`. */
  limit: number;

  /** The cursor of the page before. Without it the answer is the newest page. */
  before?: string;
};

export default OpenGroupFeedParams;
