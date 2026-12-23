import type {GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Params for the group routes about one person: taking back their invite
 * (`.../invites/withdraw`) and removing them (`.../members/remove`).
 */
type GroupPersonParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The person. */
  user_id: UserID;
};

export default GroupPersonParams;
