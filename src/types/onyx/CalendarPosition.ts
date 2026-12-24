import type {DateString} from './OnyxCommon';

/** The day a calendar was left on. */
type CalendarPosition = {
  /** The day */
  date: DateString;

  /** Whether the day was in the current month then. Such a calendar moves on when the month ends. */
  wasCurrentMonth: boolean;
};

export default CalendarPosition;
