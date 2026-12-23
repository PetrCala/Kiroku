import type {SessionEntryWithId} from '@libs/SessionEntries';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * One member's drinks out of a shared session's (`getSharedEntries`). A drink
 * nobody claimed, or that its target declined, is nobody's.
 *
 * Not for a person's own copy of a session: that one holds only their drinks,
 * and the calendar counts all of them.
 */
function personEntries(
  entries: readonly SessionEntryWithId[],
  personId: UserID,
): SessionEntryWithId[] {
  return entries.filter(
    entry => entry.target_uid === personId && !entry.declined,
  );
}

export default personEntries;
