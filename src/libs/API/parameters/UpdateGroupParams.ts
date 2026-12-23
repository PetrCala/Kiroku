import type {GroupID, GroupIconKey} from '@src/types/onyx';

/** Params for `POST /v1/groups/:id/update`. Only what changes is sent. */
type UpdateGroupParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The new name, trimmed. */
  name?: string;

  /** The key of the new picture. */
  icon?: GroupIconKey;

  /**
   * Whether everyone may invite. Turning it off also gives the group a new
   * link.
   */
  members_can_invite?: boolean;
};

export default UpdateGroupParams;
