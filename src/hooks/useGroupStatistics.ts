import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {reachesBackTo} from '@libs/GroupStatistics';
import type {StatisticsRange} from '@libs/GroupStatistics';
import {startOfYear, toDayKey, toDayNumber} from '@libs/Statistics/ledger';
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

  /** Whether days that are needed are on their way, or about to be asked for */
  isLoading: boolean;

  /**
   * Why the days of this range couldn't be read. With `isCovered`, what's here
   * is only older than it could be. A read ahead that failed says nothing as long
   * as what's here is new: the step it was for asks again.
   */
  errorKind: GroupErrorKind | undefined;

  /** Read it again */
  refresh: () => Promise<void>;
};

/** The days on screen, of which group, and what came of asking for them. */
type Asked = {
  /** Which group, and the first day that's wanted */
  question: string;

  /** Not there while they're being asked for, or are about to be */
  outcome?: {
    errorKind?: GroupErrorKind;

    /** Whether what was here before that is new enough not to be read again */
    isFresh?: boolean;
  };
};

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
  const isSharing = isEnabled && !!group?.shares_statistics;
  const statistics = isSharing ? stored : undefined;
  const today = statistics ? toDayNumber(statistics.until) : lastFinishedDay;
  const range = getRange(today);
  const wanted = toDayKey(range.wanted);
  const hasStatistics = !!statistics;
  const hasWanted = reachesBackTo(statistics, range.wanted);
  const isCovered = reachesBackTo(statistics, range.needed);
  // Somebody who goes back in time takes more than one step, so older days come
  // a year at a time. Everything else asks only for what's wanted now.
  const since =
    hasStatistics && !hasWanted ? toDayKey(startOfYear(range.wanted)) : wanted;

  // Only what's on screen now counts: what came of another group or period says
  // nothing about this one, and neither does an old failure of this one.
  const question = `${groupID}_${wanted}`;
  const [asked, setAsked] = useState<Asked>({question});
  if (asked.question !== question) {
    setAsked({question});
  }

  const canRead =
    isSharing && !!groupID && !isOffline && storedMeta.status === 'loaded';
  const settle = useCallback(
    (answer: Promise<void>): Promise<void> => {
      const note = (outcome: Asked['outcome']) =>
        setAsked(current =>
          current.question === question ? {question, outcome} : current,
        );
      return answer
        .then(() => note({}))
        .catch((error: unknown) =>
          note({
            errorKind: getGroupErrorKind(error),
            isFresh:
              !!groupID &&
              GroupStatisticsActions.isGroupStatisticsFresh(groupID),
          }),
        );
    },
    [question, groupID],
  );
  const read = useCallback(
    (): Promise<void> =>
      canRead && groupID
        ? settle(GroupStatisticsActions.openGroupStatistics(groupID, since))
        : Promise.resolve(),
    [canRead, groupID, since, settle],
  );

  const refresh = (): Promise<void> => {
    setAsked({question});
    return read();
  };

  // Runs on a visit, when the app comes back to the front, when the statistics
  // go away and when other days are wanted.
  const visit = useCallback(() => {
    if (!isFocused || !groupID) {
      return;
    }
    if (
      !hasStatistics ||
      !GroupStatisticsActions.isGroupStatisticsFresh(
        groupID,
        hasWanted ? undefined : wanted,
      )
    ) {
      read();
    } else if (!hasWanted) {
      // Asked for a moment ago, from that day or an earlier one on, and this is
      // all that came. The server has no more to give.
      settle(Promise.resolve());
    }
  }, [isFocused, groupID, hasStatistics, hasWanted, wanted, read, settle]);
  useEffect(visit, [visit]);
  useAppFocusEvent(visit);

  const {outcome} = asked;
  let errorKind: GroupErrorKind | undefined;
  if (isSharing && !isCovered && isOffline) {
    errorKind = 'offline';
  } else if (isSharing && outcome && !(isCovered && outcome.isFresh)) {
    // One that came and doesn't go back as far as the period needs is a failure
    // like any other: nothing more is on its way.
    errorKind =
      outcome.errorKind ??
      (hasStatistics && !isCovered ? 'unknown' : undefined);
  }

  return {
    statistics,
    today,
    isSharing,
    isCovered,
    isLoading: isSharing && !isCovered && !errorKind,
    errorKind,
    refresh,
  };
}

export default useGroupStatistics;
export type {GroupStatisticsState};
