import type {GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** Params for `POST /v1/groups/:id/invites`. */
type InviteToGroupParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The friends to invite, one to 39 (a full group without its owner). */
  user_ids: UserID[];
};

export default InviteToGroupParams;
