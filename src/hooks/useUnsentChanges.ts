import {useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import getUnsentChanges from '@libs/UnsentChangesUtils';
import type {UnsentChanges} from '@libs/UnsentChangesUtils';
import * as PersistedRequests from '@userActions/PersistedRequests';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import useNetwork from './useNetwork';

const liveSessionIDSelector = (session: OnyxEntry<DrinkingSession>) =>
  session?.ongoing ? session.id : undefined;

/**
 * What the user would lose by signing out now, or `undefined` for nothing. It
 * follows the queue, so it clears by itself as the writes are sent.
 */
function useUnsentChanges(): UnsentChanges | undefined {
  const [liveSessionID] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA, {
    selector: liveSessionIDSelector,
  });
  const [liveSync] = useOnyx(ONYXKEYS.ONGOING_SESSION_SYNC);
  const [parkedSessionWrites] = useOnyx(ONYXKEYS.UNSYNCED_SESSION_WRITES);
  const [heldSessionDelete] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const {isOffline} = useNetwork();

  // A live save the server refused leaves its drinks on the device with nothing
  // queued until the next try.
  const hasUnsentLiveEdits =
    !!liveSync &&
    liveSync.sessionId === liveSessionID &&
    liveSync.editedAt > (liveSync.syncedAt ?? 0);

  return useSyncExternalStore(PersistedRequests.subscribe, () =>
    getUnsentChanges({
      requests: PersistedRequests.getUnanswered(),
      hasUnsentLiveEdits,
      parkedSessionWrites,
      // Online, `Session.signOut` sends a held delete before anything else.
      isSessionDeleteStuck: !!heldSessionDelete && isOffline,
    }),
  );
}

export default useUnsentChanges;
