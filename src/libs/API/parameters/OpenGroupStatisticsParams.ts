import type {GroupID} from '@src/types/onyx';

/** Params for `GET /v1/groups/:id/statistics`. */
type OpenGroupStatisticsParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The first day wanted, as `YYYY-MM-DD`. The answer may begin earlier. */
  since: string;
};

export default OpenGroupStatisticsParams;
