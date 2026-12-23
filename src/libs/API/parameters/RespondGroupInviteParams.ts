import type {GroupID} from '@src/types/onyx';

/** Params for `POST /v1/groups/:id/invites/respond`. */
type RespondGroupInviteParams = {
  /** The group the caller was invited to. Goes into the path. */
  groupID: GroupID;

  /** Join, or drop the invite. */
  accept: boolean;
};

export default RespondGroupInviteParams;
