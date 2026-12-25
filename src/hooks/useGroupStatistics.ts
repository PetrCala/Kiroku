import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {reachesBackTo} from '@libs/GroupStatistics';
import type {StatisticsRange} from '@libs/GroupStatistics';
import {toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {DayNumber} from '@libs/Statistics/ledger';
import {resolveLocalParts} from '@libs/Statistics/localParts';
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import * as GroupStatisticsActions from '@userActions/GroupStatistics';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {GroupID, GroupStatistics} from '@src/types/onyx';
import useAppFocusEvent from './useAppFocusEvent';
import useCurrentUserData from './useCurrentUserData';
import useGroupStatisticsEnabled from './useGroupStatisticsEnabled';
import useNetwork from './useNetwork';
import useStoredGroup, {NO_GROUP} from './useStoredGroup';
import useToday from './useToday';

type GroupStatisticsState = {
  /** Everybody's days, as far as they were read. Only while the user compares */
  statistics: GroupStatistics | undefined;

  /**
   * The last day that's over, up to which everything counts: the answer's own,
   * and until there's one yesterday by the clock of this device.
   */
  today: DayNumber;

  /** Whether the user compares statistics here. Without it there's only the offer */
  isSharing: boolean;

  /**
   * Whether everything the range needs is here. If it isn't, it's either on its
   * way (`isLoading`) or `errorKind` says why not.
   */
  isCovered: boolean;

  /** Whether days that are needed are on their way */
  isLoading: boolean;

  /**
   * Why the days of this range couldn't be read. With `isCovered`, what's here
   * is only older than it could be, or a step back will have to wait.
   */
  errorKind: GroupErrorKind | undefined;

  /** Read it again */
  refresh: () => Promise<void>;
};

/** What came of the last read, and from which day on it had asked. */
type ReadOutcome = {since: string; errorKind?: GroupErrorKind};

/**
 * The last day that's over in the user's time zone, until the server says it. On
 * a device in another zone it can be a day early.
 */
function useLastFinishedDay(): DayNumber {
  const userData = useCurrentUserData();
  const timezone =
    userData?.timezone?.selected ?? CONST.DEFAULT_TIME_ZONE.selected;
  const localDay = resolveLocalParts(useToday(), timezone)?.localDay ?? '';
  return toDayNumber(localDay) - 1;
}

/**
 * The statistics of a group's people (docs/group-statistics.md, 7). They're read
 * on a visit and when the app comes to the front, unless that was in the last
 * ten minutes, at once when the server takes them away, because somebody's row
 * went, and when the period on screen comes close to days that aren't here.
 *
 * Each of these asks once. A read that failed, or brought less than it asked
 * for, isn't repeated until the next one of them.
 *
 * @param getRange - which days the screen needs, by the last day that counts
 *   (`getStatisticsRange`). That day comes with the answer, so it can't be known
 *   before this hook is called.
 */
function useGroupStatistics(
  groupID: GroupID | undefined,
  getRange: (today: DayNumber) => StatisticsRange,
): GroupStatisticsState {
  const isEnabled = useGroupStatisticsEnabled();
  const isFocused = useIsFocused();
  const {isOffline} = useNetwork();
  const {group} = useStoredGroup(groupID);
  const [stored, storedMeta] = useOnyx(
    `${ONYXKEYS.COLLECTION.GROUP_STATISTICS}${groupID ?? NO_GROUP}`,
  );
  const lastFinishedDay = useLastFinishedDay();
  const [outcome, setOutcome] = useState<ReadOutcome>();

  const isSharing = isEnabled && !!group?.shares_statistics;
  const statistics = isSharing ? stored : undefined;
  const today = statistics ? toDayNumber(statistics.until) : lastFinishedDay;
  const range = getRange(today);
  const since = toDayKey(range.wanted);
  const hasStatistics = !!statistics;
  const hasWanted = reachesBackTo(statistics, range.wanted);
  const isCovered = reachesBackTo(statistics, range.needed);

  const canRead =
    isSharing && !!groupID && !isOffline && storedMeta.status === 'loaded';
  const read = useCallback((): Promise<void> => {
    if (!canRead || !groupID) {
      return Promise.resolve();
    }
    return GroupStatisticsActions.openGroupStatistics(groupID, since)
      .then(() => setOutcome({since}))
      .catch((error: unknown) =>
        setOutcome({since, errorKind: getGroupErrorKind(error)}),
      );
  }, [canRead, groupID, since]);

  const refresh = (): Promise<void> => {
    setOutcome(undefined);
    return read();
  };

  // Runs on a visit, when the app comes back to the front, when the statistics
  // go away and when other days are wanted.
  const visit = useCallback(() => {
    if (!isFocused || !groupID) {
      return;
    }
    // Days that are wanted and aren't here are fresh too if they were asked for
    // a moment ago: the server has no more to give.
    const askedFor = hasWanted ? undefined : since;
    if (
      hasStatistics &&
      GroupStatisticsActions.isGroupStatisticsFresh(groupID, askedFor)
    ) {
      return;
    }
    read();
  }, [isFocused, groupID, hasStatistics, hasWanted, since, read]);
  useEffect(visit, [visit]);
  useAppFocusEvent(visit);

  let errorKind: GroupErrorKind | undefined;
  if (isSharing && !isCovered && isOffline) {
    errorKind = 'offline';
  } else if (isSharing && outcome?.errorKind) {
    errorKind = outcome.since === since ? outcome.errorKind : undefined;
  } else if (hasStatistics && !isCovered && outcome && outcome.since <= since) {
    // It came and doesn't go back as far as it was asked to. The contract has no
    // such answer, so it's a failure like any other and not a wait for ever.
    errorKind = 'unknown';
  }

  return {
    statistics,
    today,
    isSharing,
    isCovered,
    isLoading: isSharing && !isCovered && !isOffline && !errorKind,
    errorKind,
    refresh,
  };
}

export default useGroupStatistics;
export type {GroupStatisticsState};
