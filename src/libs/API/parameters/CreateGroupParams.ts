import type {GroupID, GroupIconKey} from '@src/types/onyx';

/**
 * Params for `POST /v1/groups`. The app makes the id, so sending the same
 * request twice makes one group.
 */
type CreateGroupParams = {
  /** The new group's id, a push id (`generatePushID`). */
  group_id: GroupID;

  /** Its name, trimmed. */
  name: string;

  /** The key of its picture. */
  icon: GroupIconKey;
};

export default CreateGroupParams;
