import {useEffect, useState, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedEntries, JoinedSessionId} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import useIsOnScreen from './useIsOnScreen';
import useNetwork from './useNetwork';

/** How long a read may take before the numbers say how old they are. */
const PATIENCE_MS = 2000;

const selectReadAt = (read: JoinedEntries | undefined) => read?.as_of;

type JoinedEntriesAge = {
  /** Whether what this device holds is how things are now */
  isCurrent: boolean;

  /**
   * When it was like that, while it isn't known to be current. `null` when
   * nobody knows.
   */
  asOf?: Timestamp | null;

  /**
   * The same once it has to be said: offline, or when a read failed or takes
   * long. A read that comes right back would only make the words flash. With
   * `null` there's no time to say, and nobody is said to be out either.
   */
  statedAsOf?: Timestamp | null;
};

/**
 * How old the sessions of a link are that this device holds. How long a read
 * takes is counted from when the user looks: after the phone was locked, they've
 * waited for nothing yet.
 *
 * @param joinedID - `undefined` for no link, which has nothing to be old
 * @param hasLoaded - Whether they come from a read of the link. What the feed has
 *   of them is never current here, and doesn't say from when it is.
 * @param isInSight - Whether the part of the screen they're on shows
 */
function useJoinedEntriesAge(
  joinedID: JoinedSessionId | undefined,
  hasLoaded = true,
  isInSight = true,
): JoinedEntriesAge {
  const {isOffline} = useNetwork();
  const isLookedAt = useIsOnScreen() && isInSight;
  const [readAt] = useOnyx(
    `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${joinedID ?? 'none'}`,
    {selector: selectReadAt},
  );
  const isReadCurrent = useSyncExternalStore(JoinedEntriesReads.subscribe, () =>
    JoinedEntriesReads.isCurrent(joinedID),
  );
  const hasFailed = useSyncExternalStore(JoinedEntriesReads.subscribe, () =>
    JoinedEntriesReads.hasFailed(joinedID),
  );
  const knownAt = hasLoaded ? readAt : undefined;
  // Without its time there's no read, whatever there was before the user left.
  const isCurrent = isReadCurrent && !isOffline && knownAt !== undefined;
  const asOf = isCurrent || !joinedID ? undefined : (knownAt ?? null);
  const isOld = asOf !== undefined;

  // Said until the numbers are current again, not only until the next try.
  const [isStated, setIsStated] = useState(false);
  const isDue = isOld && (isOffline || hasFailed);
  if (isDue && !isStated) {
    setIsStated(true);
  }
  if (!isOld && isStated) {
    setIsStated(false);
  }
  useEffect(() => {
    if (!isOld || isStated || !isLookedAt) {
      return;
    }
    const timer = setTimeout(() => setIsStated(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [isOld, isStated, isLookedAt]);

  return {isCurrent, asOf, statedAsOf: isStated || isDue ? asOf : undefined};
}

export default useJoinedEntriesAge;
export {PATIENCE_MS};
