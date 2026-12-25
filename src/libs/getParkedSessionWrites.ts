import type {OnyxEntry} from 'react-native-onyx';
import type {
  UnsyncedSessionWrite,
  UnsyncedSessionWriteList,
} from '@src/types/onyx';

/**
 * The refused session saves that wait to be sent again. Read
 * `UNSYNCED_SESSION_WRITES` through here: on iOS and Android the stored list
 * can hold a `null`, which is no save. Every delete clears its session from the
 * list by merging `{[sessionId]: null}`, and Onyx stores the first merge into a
 * key as it is. In memory the `null` is gone, so it only shows after a restart.
 */
function getParkedSessionWrites(
  list: OnyxEntry<UnsyncedSessionWriteList>,
): UnsyncedSessionWrite[] {
  return Object.values(list ?? {}).filter(write => write !== null);
}

export default getParkedSessionWrites;
