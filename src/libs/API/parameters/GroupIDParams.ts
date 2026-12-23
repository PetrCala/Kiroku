import type {GroupID} from '@src/types/onyx';

/**
 * Params for the group routes that need nothing but the group: reading it, its
 * link code (and a new one), its month, the preview behind an invite, and
 * deleting it.
 */
type GroupIDParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;
};

export default GroupIDParams;
