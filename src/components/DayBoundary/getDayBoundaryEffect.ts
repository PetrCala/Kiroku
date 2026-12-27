import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {timestampToDateString} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import {formatDayStartHour, getMovedSessions} from '@libs/DayBoundaryPreview';
import type {MovedSession} from '@libs/DayBoundaryPreview';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {formatDay, formatTime, getDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import type {DrinkingSessionList} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

type DayBoundaryEffectParams = {
  /**
   * The user's own sessions, as far as this device has them. Those that no hour
   * moves can be left out (`getMovableSessions`).
   */
  sessions: DrinkingSessionList | null | undefined;

  /** Whether the device has the whole history */
  isHistoryComplete: boolean;

  /** The hour in force */
  from: DayStartHour;

  /** The chosen hour */
  to: DayStartHour;

  /** The reader's day (`useToday`) */
  today: Timestamp;

  translate: LocaleContextProps['translate'];
  locale: Locale;
};

type DayBoundaryEffectText = {
  /** What happens, which is written in bold */
  change: string;

  /** The rest of the line */
  detail?: string;
};

/**
 * The sessions that some hour can move: those that change day between midnight
 * and the last hour of the range. Any two hours in it move only some of these.
 * Working out a day asks for the clock of a timezone, which is slow on a phone,
 * so the whole history is gone over once and not on every step of the picker.
 */
function getMovableSessions(
  sessions: DrinkingSessionList | null | undefined,
): DrinkingSessionList {
  const {MIDNIGHT, HOURS} = CONST.DAY_BOUNDARY;
  return Object.fromEntries(
    getMovedSessions(sessions, {
      from: MIDNIGHT,
      to: HOURS[HOURS.length - 1],
    }).map(({sessionId, session}) => [sessionId, session]),
  );
}

/**
 * When the latest of the moved sessions started, by its own clock. That's the
 * date the clock showed and not the day the session counts in, or 01:30 would
 * look like the hour of another night.
 */
function describeLatest(
  {session}: MovedSession,
  {today, translate, locale}: DayBoundaryEffectParams,
): string {
  const start = Number(session.start_time);
  const timezone = getSessionTimezone(session);
  const day = getDay(start, timezone);
  const isThisYear =
    day.slice(0, 4) === timestampToDateString(today).slice(0, 4);
  return translate('dayBoundary.effect.latest', {
    day: formatDay(
      day,
      translate(
        isThisYear
          ? 'dayBoundary.effect.dayFormat'
          : 'dayBoundary.effect.dayWithYearFormat',
      ),
      DateUtils.getDateFnsLocale(locale),
    ),
    time: formatTime(start, timezone),
  });
}

/**
 * What the chosen hour would do to the user's own sessions, in words. There's no
 * number until the whole history is on the device, because it would grow while
 * it's being read.
 */
function getDayBoundaryEffect(
  params: DayBoundaryEffectParams,
): DayBoundaryEffectText {
  const {sessions, isHistoryComplete, from, to, translate} = params;

  if (from === to) {
    return {
      change: translate('dayBoundary.effect.nothing'),
      detail:
        to === CONST.DAY_BOUNDARY.MIDNIGHT
          ? translate('dayBoundary.effect.midnight')
          : undefined,
    };
  }

  const isLater = to > from;
  if (!isHistoryComplete) {
    const range = {
      from: formatDayStartHour(isLater ? from : to),
      to: formatDayStartHour(isLater ? to : from),
    };
    return {
      change: isLater
        ? translate('dayBoundary.effect.unknownBack', range)
        : translate('dayBoundary.effect.unknownForward', range),
    };
  }

  const moved = getMovedSessions(sessions, {from, to});
  const [latest] = moved;
  if (!latest) {
    return {change: translate('dayBoundary.effect.none')};
  }
  const count = {count: moved.length};
  return {
    change: isLater
      ? translate('dayBoundary.effect.back', count)
      : translate('dayBoundary.effect.forward', count),
    detail: describeLatest(latest, params),
  };
}

export default getDayBoundaryEffect;
export {getMovableSessions};
export type {DayBoundaryEffectText};
