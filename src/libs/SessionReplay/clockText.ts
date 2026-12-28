import {formatTime} from '@libs/ZonedTime';

/**
 * A time of a timed night as it's told (docs/session-replay.md, 8.2): in the
 * session's timezone and in 24 hours, as the app writes every time of day.
 * "21:35" on the clock, "20:00" for a whole hour on the line. It's the app's
 * own `formatTime`, so if the app ever tells times another way, so does this.
 * `undefined` for a time that can't be told.
 */
function formatNightTime(ts: number, timezone: string): string | undefined {
  const text = formatTime(ts, timezone);
  return text === '' ? undefined : text;
}

export default formatNightTime;
