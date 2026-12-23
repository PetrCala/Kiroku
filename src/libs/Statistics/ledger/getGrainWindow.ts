import type {WeekStart} from '@libs/Statistics/types';
import {
  DAYS_PER_WEEK,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
} from './dayNumber';
import type {DayNumber, DayWindow, Grain} from './types';

/** The calendar day, week, month, quarter or year that `day` falls in. */
function getGrainWindow(
  day: DayNumber,
  grain: Grain,
  weekStart: WeekStart,
): DayWindow {
  switch (grain) {
    case 'week': {
      const start = startOfWeek(day, weekStart);
      return {start, end: start + DAYS_PER_WEEK - 1};
    }
    case 'month':
      return {start: startOfMonth(day), end: startOfMonth(day, 1) - 1};
    case 'quarter':
      return {start: startOfQuarter(day), end: startOfQuarter(day, 1) - 1};
    case 'year':
      return {start: startOfYear(day), end: startOfYear(day, 1) - 1};
    case 'day':
    default:
      return {start: day, end: day};
  }
}

export default getGrainWindow;
