import {useEffect, useState, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedEntries, JoinedSessionId} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import useNetwork from './useNetwork';

/** How long a read may take before the numbers say how old they are. */
const PATIENCE_MS = 2000;

const selectReadAt = (read: JoinedEntries | undefined) => read?.as_of;

type JoinedEntriesAge = {
  /** Whether what this device holds is how things are now */
  isCurrent: boolean;

  /** When it was like that, while it isn't known to be current */
  asOf?: Timestamp;

  /**
   * The same once it has to be said: offline, or when a read failed or takes
   * long. A read that comes right back would only make the words flash.
   */
  statedAsOf?: Timestamp;
};

/** How old the sessions of a link are that this device holds. */
function useJoinedEntriesAge(
  joinedID: JoinedSessionId | undefined,
): JoinedEntriesAge {
  const {isOffline} = useNetwork();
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
  const isCurrent = isReadCurrent && !isOffline;
  const asOf = isCurrent ? undefined : readAt;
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
    if (!isOld || isStated) {
      return;
    }
    const timer = setTimeout(() => setIsStated(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [isOld, isStated]);

  return {isCurrent, asOf, statedAsOf: isStated || isDue ? asOf : undefined};
}

export default useJoinedEntriesAge;
export {PATIENCE_MS};
