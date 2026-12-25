import type {GroupID, GroupStatisticsLevel} from '@src/types/onyx';

/** Params for `POST /v1/groups/:id/compare`. */
type SetGroupCompareParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** Whether the caller compares their month there. `false` ends both. */
  share: boolean;

  /**
   * What the caller shows of their statistics there. Only with `share` on, and
   * without it a level that's there stays.
   */
  statistics?: GroupStatisticsLevel;
};

export default SetGroupCompareParams;
