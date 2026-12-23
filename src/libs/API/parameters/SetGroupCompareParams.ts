import type {GroupID} from '@src/types/onyx';

/** Params for `POST /v1/groups/:id/compare`. */
type SetGroupCompareParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** Whether the caller compares their month there. */
  share: boolean;
};

export default SetGroupCompareParams;
