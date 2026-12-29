import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import ONYXKEYS from '@src/ONYXKEYS';
import type {GroupID, GroupMonths} from '@src/types/onyx';
import useAppFocusEvent from './useAppFocusEvent';
import useHasReadOnyx from './useHasReadOnyx';
import useNetwork from './useNetwork';
import useStoredGroup, {NO_GROUP} from './useStoredGroup';

type GroupMonthsState = {
  /** The comparison, this month and last. Only while the user takes part in it */
  months: GroupMonths | undefined;

  /** Whether the user takes part in it. Without it there's only the offer */
  isSharing: boolean;

  /** Whether it's on its way with nothing to show meanwhile */
  isLoading: boolean;

  /** Why the last read failed, if it did */
  errorKind: GroupErrorKind | undefined;

  /** Read it again */
  refresh: () => Promise<void>;
};

/**
 * The comparison of a group (docs/groups.md, 8.4). It's read once the group is
 * there and says that the user takes part, and not again for ten minutes, which
 * is how long the server keeps the counts. After that, coming back to the screen
 * or to the app reads it again: overnight another day is over. When the server
 * clears it, because somebody's row went away, it's read at once.
 */
function useGroupMonths(groupID: GroupID | undefined): GroupMonthsState {
  const isFocused = useIsFocused();
  const {isOffline} = useNetwork();
  const {group} = useStoredGroup(groupID);
  const monthsKey =
    `${ONYXKEYS.COLLECTION.GROUP_MONTHS}${groupID ?? NO_GROUP}` as const;
  const [storedMonths] = useOnyx(monthsKey);
  // The server empties the key while a page follows it, and `status` would then
  // say `loading` to the next one for good.
  const areMonthsRead = useHasReadOnyx(useMemo(() => [monthsKey], [monthsKey]));
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();
  const isSharing = !!group?.shares_month;
  const hasMonths = !!storedMonths;
  const canRead = isSharing && !!groupID && !isOffline && areMonthsRead;

  const read = useCallback((): Promise<void> => {
    if (!canRead || !groupID) {
      return Promise.resolve();
    }
    return GroupActions.openGroupMonths(groupID)
      .then(() => setErrorKind(undefined))
      .catch((error: unknown) =>
        setErrorKind(GroupActions.getGroupErrorKind(error)),
      );
  }, [canRead, groupID]);

  const refresh = (): Promise<void> => {
    setErrorKind(undefined);
    return read();
  };

  // Runs on a visit, when the app comes back to the front and when the months go
  // away, and after a failure not again until one of the three.
  const visit = useCallback(() => {
    if (!isFocused || !groupID) {
      return;
    }
    if (hasMonths && GroupActions.isGroupMonthsFresh(groupID)) {
      return;
    }
    read();
  }, [isFocused, groupID, hasMonths, read]);
  useEffect(visit, [visit]);
  useAppFocusEvent(visit);

  const months = isSharing ? storedMonths : undefined;
  return {
    months,
    isSharing,
    isLoading: isSharing && !months && !isOffline && !errorKind,
    errorKind: isSharing && !months && isOffline ? 'offline' : errorKind,
    refresh,
  };
}

export default useGroupMonths;
export type {GroupMonthsState};
