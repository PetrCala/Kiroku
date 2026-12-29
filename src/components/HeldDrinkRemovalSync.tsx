import {useEffect, useRef} from 'react';
import {AppState} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import useCachedDrinkingSessions from '@hooks/useCachedDrinkingSessions';
import useHasReadOnyx from '@hooks/useHasReadOnyx';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import getPlatform from '@libs/getPlatform';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {HeldDrinkRemoval} from '@src/types/onyx';

// By their callbacks, since `status` goes back to `loading` once a key has been
// emptied and another component starts to follow it.
const HELD_KEYS = [ONYXKEYS.HELD_DRINK_REMOVAL];
const LIVE_KEYS = [ONYXKEYS.ONGOING_SESSION_DATA];

/**
 * Sends a removed round when there's no point in waiting for an undo any longer
 * (`actions/DrinkRemoval`), by the rules a deleted session has
 * (`HeldSessionDeleteSync`): left over from a closed app at the next launch,
 * and at once when the app goes to the background, except on the web.
 *
 * Renders nothing.
 */
function HeldDrinkRemovalSync() {
  const isEnabled = useSharedSessionsEnabled();
  const isJoinedEnabled = useJoinedSessionsEnabled();
  const [held] = useOnyx(ONYXKEYS.HELD_DRINK_REMOVAL);
  const [sharedSession] = useOnyx(
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${held?.sessionId}`,
  );
  // A drink from a joined session is in either copy of it, and a launch reads
  // them from storage in any order.
  const [sessionsByUser, storedMeta] = useCachedDrinkingSessions();
  const [liveSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const isHeldRead = useHasReadOnyx(HELD_KEYS);
  const isLiveRead = useHasReadOnyx(LIVE_KEYS);
  const areSessionsRead = storedMeta.status === 'loaded' && isLiveRead;

  // Only what was there at launch is left over; `null` once that is settled.
  // On the web, a record that appears later can be another tab's.
  const leftoverRef = useRef<HeldDrinkRemoval | null | undefined>(undefined);
  useEffect(() => {
    if (!isHeldRead) {
      return;
    }
    if (leftoverRef.current === undefined) {
      leftoverRef.current = held ?? null;
    }
    const leftover = leftoverRef.current;
    if (
      leftover &&
      DrinkRemoval.sendLeftoverDrinkRemoval(leftover, areSessionsRead)
    ) {
      leftoverRef.current = null;
    }
  }, [
    held,
    isHeldRead,
    isEnabled,
    isJoinedEnabled,
    sharedSession,
    sessionsByUser,
    liveSession,
    areSessionsRead,
  ]);

  useEffect(() => {
    const isWeb = getPlatform() === CONST.PLATFORM.WEB;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'background' || isWeb) {
        return;
      }
      DrinkRemoval.sendHeldDrinkRemoval();
    });
    return () => subscription.remove();
  }, []);

  return null;
}

export default HeldDrinkRemovalSync;
