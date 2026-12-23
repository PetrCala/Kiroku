import type {DrinkingSessionId, GroupID} from '@src/types/onyx';

/** Params for `POST /v1/groups/:id/sessions`. The caller hosts the session. */
type AddGroupSessionParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The caller's own live session, shared by this call if it isn't yet. */
  session_id: DrinkingSessionId;

  /** The live shared session the caller agreed to leave for it. */
  leave_session_id?: DrinkingSessionId;
};

export default AddGroupSessionParams;
