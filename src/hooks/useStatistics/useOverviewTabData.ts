import {useMemo} from 'react';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLastCalendarDay from '@hooks/useLastCalendarDay';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useStatsContext from '@hooks/useStatsContext';
import {dateStringToDate} from '@libs/DataHandling';
import {buildOverviewModel, pickGranularity} from '@libs/Statistics/overview';
import type {
  Granularity,
  PeriodSummary,
  SubPeriodPoint,
  Thresholds,
} from '@libs/Statistics/overview';
import {
  selectHasEverLogged,
  selectIsSparse,
} from '@libs/Statistics/overviewSelectors';
import useDrinkEvents from './useDrinkEvents';

/** Mirrors the seeded `units_to_colors` default (see User onboarding). */
const DEFAULT_THRESHOLDS: Thresholds = {yellow: 5, orange: 10};

type OverviewTabData = {
  isLoading: boolean;
  hasEverLogged: boolean;
  isSparse: boolean;
  /** True when a comparison window is active (drives delta rendering). */
  comparisonActive: boolean;
  thresholds: Thresholds;
  /** Scorecard metrics for the selected range. */
  current: PeriodSummary;
  /** Same metrics for the comparison window, or null when comparison is off. */
  previous: PeriodSummary | null;
  /**
   * Gap-filled per-sub-period units for the selected range. Feeds both the
   * hero sparkline (trajectory) and the texture bar-list (shape) — one source
   * so the two visuals always agree on granularity.
   */
  subPeriods: SubPeriodPoint[];
  /** Sub-period bucket size for the selected range (drives label framing). */
  granularity: Granularity;
};

/**
 * Single composed data hook backing the Overview tab. Reads the event stream
 * once and derives the total-alcohol scorecard for the selected range plus its
 * previous-period twin, all clamped to the last day. Thresholds come from the user's
 * `units_to_colors` preference so "days over X" means the same here as on the
 * home and stats calendars.
 */
function useOverviewTabData(): OverviewTabData {
  const {events, isLoading} = useDrinkEvents();
  const {range, comparisonRange} = useStatsContext();
  const preferences = useCurrentUserPreferences();
  const thresholds = useMemo(
    () => preferences?.units_to_colors ?? DEFAULT_THRESHOLDS,
    [preferences?.units_to_colors],
  );

  const lastDay = useLastCalendarDay(
    useCurrentUserDrinkingSessions(),
    undefined,
    useOwnDayStartHour(),
  );

  // One fused pass for the current window (per-day + sub-period sums + session
  // count), plus one more only when a comparison is active.
  const {current, previous, subPeriods} = useMemo(
    () =>
      buildOverviewModel(
        events,
        range,
        comparisonRange,
        dateStringToDate(lastDay),
        thresholds,
      ),
    [events, range, comparisonRange, lastDay, thresholds],
  );
  const granularity = useMemo(() => pickGranularity(range), [range]);

  const hasEverLogged = selectHasEverLogged(events);
  const weeksWithData = useMemo(() => {
    const weeks = new Set<string>();
    for (const e of events) {
      if (e.units > 0) {
        weeks.add(e.localIsoWeek);
      }
    }
    return weeks.size;
  }, [events]);
  const isSparse = selectIsSparse(events, weeksWithData);

  return {
    isLoading,
    hasEverLogged,
    isSparse,
    comparisonActive: comparisonRange !== null,
    thresholds,
    current,
    previous,
    subPeriods,
    granularity,
  };
}

export default useOverviewTabData;
export type {OverviewTabData};
