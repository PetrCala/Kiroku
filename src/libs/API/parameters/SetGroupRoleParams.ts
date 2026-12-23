import type {GroupID, GroupRole} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** Params for `POST /v1/groups/:id/members/role`. Owner only. */
type SetGroupRoleParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The member whose role changes. */
  user_id: UserID;

  /** The new role. `owner` hands the group over, and the caller becomes an admin. */
  role: GroupRole;
};

export default SetGroupRoleParams;
