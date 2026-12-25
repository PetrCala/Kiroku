import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry, UseOnyxResult} from 'react-native-onyx';
import omitHeldSession from '@libs/omitHeldSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserDrinkingSessionsList} from '@src/types/onyx';

/**
 * The sessions to show, by user: `CACHED_DRINKING_SESSIONS` without the one
 * that was just deleted, while that can still be undone
 * (`actions/SessionDelete`). Every screen, total and calendar colour reads the
 * sessions through here, so they all follow a delete and its undo.
 */
function useCachedDrinkingSessions(): UseOnyxResult<
  OnyxEntry<UserDrinkingSessionsList>
> {
  const [sessionsByUser, metadata] = useOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS);
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const visible = useMemo(
    () => omitHeldSession(sessionsByUser, held),
    [sessionsByUser, held],
  );
  return [visible, metadata];
}

export default useCachedDrinkingSessions;
