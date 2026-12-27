import {useMemo} from 'react';
import type {DateData} from 'react-native-calendars';
import useAccountTimezone from '@hooks/useAccountTimezone';
import useDayStartHour from '@hooks/useDayStartHour';
import useLastCalendarDay from '@hooks/useLastCalendarDay';
import {resolveWeekStart} from '@hooks/useStatistics/useDrinkEvents';
import useToday from '@hooks/useToday';
import {dateStringToDate} from '@libs/DataHandling';
import {buildDrinkEvents} from '@libs/Statistics';
import {buildMonthlyStats, DEFAULT_THRESHOLDS} from '@libs/Statistics/overview';
import type {MonthlyStats} from '@libs/Statistics/overview';
import CONST from '@src/CONST';
import type {
  DrinkingSessionList,
  Preferences,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type UseUserMonthlyStatsParams = {
  userID: UserID;
  visibleDate: DateData;
  /** That user's windowed sessions (e.g. from `useDrinkingSessionsFetch`). */
  drinkingSessionData: DrinkingSessionList | undefined;
  /** That user's preferences (drinks→units, thresholds, week and day start). */
  preferences: Preferences | undefined;
  isLoading: boolean;
};

/**
 * Monthly stats for an arbitrary user (self or friend), so
 * `MonthlyOverviewCard` can be reused on the profile screen. Builds the event
 * stream from the caller-supplied sessions + that user's preferences (the caller
 * owns the fetching), then reuses `buildMonthlyStats`. No live
 * overlay — a profile is a historical view (`liveExtraUnits` is always 0).
 */
function useUserMonthlyStats({
  userID,
  visibleDate,
  drinkingSessionData,
  preferences,
  isLoading,
}: UseUserMonthlyStatsParams): MonthlyStats {
  const drinksToUnits = preferences?.drinks_to_units;
  const weekStart = resolveWeekStart(preferences?.first_day_of_week);
  // Also for a friend's sessions without a timezone, as in the calendar: the
  // server doesn't send the friend's own.
  const accountTimezone = useAccountTimezone();

  const thresholds = useMemo(
    () => preferences?.units_to_colors ?? DEFAULT_THRESHOLDS,
    [preferences?.units_to_colors],
  );

  // Both months are clamped to the calendar's last day (see `useHomeStats`).
  const today = useToday();
  const dayStartHour = useDayStartHour(preferences);
  const lastDay = useLastCalendarDay(
    drinkingSessionData,
    undefined,
    dayStartHour,
  );

  const events = useMemo(() => {
    const userSessions: UserDrinkingSessionsList | undefined =
      drinkingSessionData ? {[userID]: drinkingSessionData} : undefined;
    return buildDrinkEvents(
      userSessions,
      drinksToUnits,
      CONST.DRINK_DEFAULTS,
      accountTimezone,
      weekStart,
      dayStartHour,
    );
  }, [
    drinkingSessionData,
    userID,
    drinksToUnits,
    accountTimezone,
    weekStart,
    dayStartHour,
  ]);

  const {year, month} = visibleDate;
  // No persisted floor is threaded for a friend; `buildMonthlyStats` falls back
  // to the earliest loaded event to decide whether a baseline exists.
  const {current, previous, subPeriods, isCurrentMonth, comparisonAvailable} =
    useMemo(
      () =>
        buildMonthlyStats(
          events,
          year,
          month,
          new Date(today),
          dateStringToDate(lastDay),
          thresholds,
        ),
      [events, year, month, today, lastDay, thresholds],
    );

  return {
    isLoading,
    current,
    previous,
    subPeriods,
    liveExtraUnits: 0,
    isCurrentMonth,
    comparisonAvailable,
  };
}

export default useUserMonthlyStats;
