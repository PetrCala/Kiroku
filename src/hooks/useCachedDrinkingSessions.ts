import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry, UseOnyxResult} from 'react-native-onyx';
import omitHeldSession from '@libs/omitHeldSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserDrinkingSessionsList} from '@src/types/onyx';

/** A key nothing is stored under, for whoever doesn't need the sessions now. */
const NO_SESSIONS_KEY =
  `${ONYXKEYS.COLLECTION.SHARED_SESSION}none` as typeof ONYXKEYS.CACHED_DRINKING_SESSIONS;

/**
 * The sessions to show, by user: `CACHED_DRINKING_SESSIONS` without the one
 * that was just deleted, while that can still be undone
 * (`actions/SessionDelete`). Every screen, total and calendar colour reads the
 * sessions through here, so they all follow a delete and its undo.
 *
 * @param isNeeded - `false` while the caller has no use for them: it then hears
 *   nothing about them, and has nothing to do when one changes
 */
function useCachedDrinkingSessions(
  isNeeded = true,
): UseOnyxResult<OnyxEntry<UserDrinkingSessionsList>> {
  const [sessionsByUser, metadata] = useOnyx(
    isNeeded ? ONYXKEYS.CACHED_DRINKING_SESSIONS : NO_SESSIONS_KEY,
    {allowDynamicKey: true},
  );
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const visible = useMemo(
    () => omitHeldSession(sessionsByUser, held),
    [sessionsByUser, held],
  );
  return [visible, metadata];
}

export default useCachedDrinkingSessions;
