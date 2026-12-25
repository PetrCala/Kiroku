import type {DrinkKey} from './Drinks';
import type {UserID} from './OnyxCommon';

/**
 * How the people of a group compare, as kiroku-api sends it
 * (docs/group-statistics.md, 7.3).
 */

/** What somebody agreed to show: everything, or only their alcohol-free days. */
type GroupStatisticsLevel = 'amounts' | 'days';

/** A day with drinks of somebody who shows amounts. */
type GroupStatisticsDay = {
  /** How many sessions with drinks started on it */
  sessions: number;

  /** How many drinks of each kind */
  drinks: Partial<Record<DrinkKey, number>>;
};

/** One person's days with drinks, as far as the user may see them. */
type GroupStatisticsPerson = {
  /**
   * The lower of the user's level and theirs. With `month` they only agreed to
   * the month comparison, and nothing else is sent about them.
   */
  shares: GroupStatisticsLevel | 'month';

  /**
   * Their first day with drinks (`YYYY-MM-DD`), when their history begins after
   * `since`. Later than `until`: nothing counts yet.
   */
  from?: string;

  /** Their days with drinks, by `YYYY-MM-DD`. `true` without amounts */
  days?: Record<string, true | GroupStatisticsDay>;
};

/** The statistics of a group's people, always replaced as a whole. */
type GroupStatistics = {
  /** The first day it covers (`YYYY-MM-DD`) */
  since: string;

  /** The last day that's over for the user (`YYYY-MM-DD`) */
  until: string;

  /** The user, and their friends in the group who compare too */
  people: Record<UserID, GroupStatisticsPerson>;
};

/** The kinds of period there are to compare. */
type GroupStatisticsPeriodKind = 'week' | 'month' | 'halfYear' | 'year';

/** What there is to compare. */
type GroupStatisticsFigure = 'freeDays' | 'units' | 'sessions' | 'drinks';

/** What the user looked at last. Kept on the device, for all groups together. */
type GroupStatisticsView = {
  /** The kind of period */
  kind?: GroupStatisticsPeriodKind;

  /** The figure */
  figure?: GroupStatisticsFigure;
};

export default GroupStatistics;
export type {
  GroupStatisticsDay,
  GroupStatisticsFigure,
  GroupStatisticsLevel,
  GroupStatisticsPeriodKind,
  GroupStatisticsPerson,
  GroupStatisticsView,
};
