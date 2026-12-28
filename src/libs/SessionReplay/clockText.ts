import {formatTime} from '@libs/ZonedTime';
import type {SessionReplayFrame, SessionReplayTimeline} from '.';

/**
 * How a timed night's times are told (docs/session-replay.md, 5): in the
 * session's timezone, with the app's own `formatTime`. That's 24 hours, as the
 * app writes times of day everywhere. `is24Hour: false` tells them on a
 * 12-hour clock instead, for a caller that follows the device.
 */

/** "21:35" as `HH` and `mm`, or nothing for a time that can't be told. */
function readTime(
  ts: number,
  timezone: string,
): {hours: number; text: string} | undefined {
  const text = formatTime(ts, timezone);
  const hours = Number(text.slice(0, 2));
  return text && Number.isFinite(hours) ? {hours, text} : undefined;
}

function getHalfOfDay(hours: number): string {
  return hours < 12 ? 'AM' : 'PM';
}

function getTwelveHour(hours: number): number {
  return hours % 12 === 0 ? 12 : hours % 12;
}

/** A time of the night: "21:35", or "9:35 PM" on a 12-hour clock. */
function formatNightTime(
  ts: number,
  timezone: string,
  is24Hour = true,
): string | undefined {
  const time = readTime(ts, timezone);
  if (!time || is24Hour) {
    return time?.text;
  }
  return `${getTwelveHour(time.hours)}:${time.text.slice(3, 5)} ${getHalfOfDay(time.hours)}`;
}

/** A whole hour on the night's line: "21:00", or "9 PM" on a 12-hour clock. */
function formatNightHour(
  ts: number,
  timezone: string,
  is24Hour = true,
): string | undefined {
  const time = readTime(ts, timezone);
  if (!time || is24Hour) {
    return time?.text;
  }
  return `${getTwelveHour(time.hours)} ${getHalfOfDay(time.hours)}`;
}

/**
 * What stands where the duration sits while a timed night plays: its clock,
 * as far as the frame has it, "21:35". `undefined` at rest and on a plain
 * night, where the duration stands as it always does.
 */
function getSessionReplayClockText(
  frame: Pick<SessionReplayFrame, 'clock'>,
  timeline: Pick<SessionReplayTimeline, 'night'>,
  is24Hour = true,
): string | undefined {
  const {night} = timeline;
  if (frame.clock === undefined || !night) {
    return undefined;
  }
  return formatNightTime(frame.clock, night.timezone, is24Hour);
}

export {formatNightHour, formatNightTime, getSessionReplayClockText};
