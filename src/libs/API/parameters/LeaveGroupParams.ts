import type {GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** Params for `POST /v1/groups/:id/leave`. */
type LeaveGroupParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** Who takes over, when the owner leaves. Without it the server picks. */
  successor_id?: UserID;
};

export default LeaveGroupParams;
