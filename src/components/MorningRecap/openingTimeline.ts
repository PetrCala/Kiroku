import {formatTime, getUtcOffset} from '@libs/ZonedTime';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {EveningLineOpening} from './EveningLine';
import type {RecapLineLayout} from './lineLayout';
import type {RecapLineModel} from './types';

/**
 * The numbers of the recap's opening. The clock runs back from now to the
 * night's first drink, and everything on the screen follows it:
 *
 * 1. The small hours. The line of the night slides under a marker that stands
 *    still, and the clock flips one whole hour as each tick passes it.
 * 2. The evening. The line stands still and the marker moves left along it.
 *    Each logged mark lights up as the marker gets to it, is counted, and
 *    shrinks to a dot. Only the first one stays whole.
 * 3. The landing on the first drink, which is the recap's first screen.
 *
 * All of it is worked out once, here, from the night and the line's layout.
 * A frame is then a pure function of the time since the opening began
 * (`getOpeningFrame`), so it can be drawn on the UI thread, skipped and tested.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** How long the opening takes, and with reduced motion */
const OPENING_MS = 1900;
const CALM_OPENING_MS = 900;

/** The clock runs back between these two moments of the opening. */
const REWIND_START = 200;
const REWIND_END = 1520;

/** The clock's time is handed to the line this often, in ms. It reads between two entries. */
const CLOCK_STEP = 10;

/** What the clock shows is worked out this often, in ms */
const TEXT_STEP = 2;

/** The first mark is hit this long before the clock is at it: the curve only just gets there. */
const FIRST_HIT_EARLY = 4 * MINUTE_MS;

/** The morning sky is whole until the clock is this far back, and gone at the line's end. */
const DAWN_HOLD = 90 * MINUTE_MS;
const DAWN_MIN_FADE = 30 * MINUTE_MS;

/**
 * "This morning" gives way to the night's name as the line settles. On a night
 * that ended shortly before the recap that's at once, so it waits until this
 * long into the opening at least, to be read first.
 */
const MIN_TITLE_SWAP = 440;

/** What arrives last comes in from here on, and from this far below, in points. */
const LANDING_START = REWIND_END - 100;
const LANDING_RISE = 8;

/** With reduced motion: this morning, then last night. Nothing moves. */
const CALM = {
  swapStart: 460,
  swapEnd: 760,
  clockOut: 600,
  clockTurn: 610,
  clockInStart: 620,
  clockInEnd: 780,
  landingStart: 660,
};

type OpeningTimeline = {
  /** Reduced motion: no rewind, one cross-fade */
  isCalm: boolean;

  /** How long it takes, in ms */
  duration: number;

  /** Where the clock starts, and the first drink, where it ends */
  now: Timestamp;
  first: Timestamp;

  /** The clock's time every `clockStep` ms from 0 on */
  clock: Timestamp[];
  clockStep: number;

  /** When the clock gets to the line's right end and the line stops sliding, in ms */
  edge: number;

  /** When "This morning" has given way to the night's name, in ms */
  titleSwap: number;

  /** When the clock gets to each logged mark, in ms. One for each of the layout's `logged`. */
  hits: number[];

  /**
   * What the clock shows: each text from its start, in ms, until the next
   * one's. The first is the time now on the device, the last the first drink's.
   */
  clockTexts: string[];
  clockStarts: number[];

  /**
   * The drinks counted so far, from each start on, in ms. The last entry is
   * every logged drink.
   */
  counts: number[];
  countStarts: number[];

  /** Whether the count runs up. With one mark there's nothing to count. */
  isCounting: boolean;
};

/** One frame of the opening: opacities from 0 to 1, indexes into the timeline's lists. */
type OpeningFrame = {
  /** "Last night" over the title */
  kicker: number;

  /** "This morning" and today's date */
  morning: number;

  /** The night's name and the line under it */
  night: number;

  clock: number;

  /** Which of `clockTexts` the clock shows */
  clockIndex: number;

  /** The line under the clock */
  count: number;

  /** Which of `counts` it says */
  countIndex: number;

  /** The icon, the label and the buttons, which arrive last */
  landing: number;

  /** How far below their places the icon and the buttons still are, in points */
  landingRise: number;
};

/** What the morning sky needs, apart from the rest. The frame draws it. */
type OpeningSky = {
  isCalm: boolean;
  clock: Timestamp[];
  clockStep: number;

  /** The clock times between which the morning fades away */
  goneAt: Timestamp;
  wholeAt: Timestamp;
};

function clamp(value: number): number {
  'worklet';

  return Math.max(0, Math.min(1, value));
}

/** How far `time` is from `start` to `end`, from 0 to 1. */
function getProgress(time: number, start: number, end: number): number {
  'worklet';

  return clamp((time - start) / (end - start));
}

/** A CSS cubic-bezier, the same curve Reanimated's `Easing.bezier` gives. */
function bezier(
  x: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  'worklet';

  if (x <= 0) {
    return 0;
  }
  if (x >= 1) {
    return 1;
  }
  let low = 0;
  let high = 1;
  let u = x;
  for (let i = 0; i < 24; i++) {
    const value =
      ((1 - 3 * x2 + 3 * x1) * u + (3 * x2 - 6 * x1)) * u * u + 3 * x1 * u;
    if (Math.abs(value - x) < 1e-5) {
      break;
    }
    if (value < x) {
      low = u;
    } else {
      high = u;
    }
    u = (low + high) / 2;
  }
  return ((1 - 3 * y2 + 3 * y1) * u + (3 * y2 - 6 * y1)) * u * u + 3 * y1 * u;
}

/** Arrive and settle. */
function settle(progress: number): number {
  'worklet';

  return bezier(progress, 0.2, 0.7, 0.2, 1);
}

/** The clock: quick through the small hours, slower and slower into the evening. */
function rewind(progress: number): number {
  return bezier(progress, 0.3, 0.2, 0.3, 1);
}

/** The time on the clock, `time` ms into the opening. */
function getRewindClock(time: number, now: Timestamp, first: Timestamp) {
  return (
    now + (first - now) * rewind(getProgress(time, REWIND_START, REWIND_END))
  );
}

/** When the clock, running back, gets to `ts`, in ms. */
function getRewindTime(ts: Timestamp, now: Timestamp, first: Timestamp) {
  let low = REWIND_START;
  let high = REWIND_END;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (getRewindClock(middle, now, first) > ts) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low;
}

function sampleClock(now: Timestamp, first: Timestamp): Timestamp[] {
  return Array.from({length: OPENING_MS / CLOCK_STEP + 1}, (_, index) =>
    getRewindClock(index * CLOCK_STEP, now, first),
  );
}

/** The clock's time at `time`, read between the two nearest entries. */
function getClockAt(time: number, clock: number[], step: number): number {
  'worklet';

  const last = clock.length - 1;
  const at = Math.max(0, Math.min(last, time / step));
  const index = Math.floor(at);
  const before = clock[index];
  return before + (clock[Math.min(last, index + 1)] - before) * (at - index);
}

/** Which entry of a list of starts `time` is in: the last one that has begun. */
function getStepIndex(time: number, starts: number[]): number {
  'worklet';

  let index = 0;
  for (let i = 1; i < starts.length && starts[i] <= time; i++) {
    index = i;
  }
  return index;
}

/**
 * What the clock shows on its way back, as instants. The digits never turn to
 * noise: whole hours while the line slides (one as each tick passes the
 * marker), half hours through the evening, each group's own time as the clock
 * gets near it, and single steps at the very end. The steps and the groups'
 * times don't line up, so the list is made to only ever go back.
 */
function getShownInstants(
  model: Pick<RecapLineModel, 'from' | 'to' | 'groups'>,
  now: Timestamp,
  first: Timestamp,
): Array<{at: number; ts: Timestamp}> {
  const shown: Array<{at: number; ts: Timestamp}> = [];
  let lowest = now;
  for (let time = 0; time <= OPENING_MS; time += TEXT_STEP) {
    const clock = getRewindClock(time, now, first);
    let ts: Timestamp;
    if (clock > model.to) {
      // Counted from the line's end, where the hour ticks are counted from.
      ts = model.to + Math.ceil((clock - model.to) / HOUR_MS) * HOUR_MS;
    } else {
      const left = clock - first;
      let step = MINUTE_MS;
      if (left > 50 * MINUTE_MS) {
        step = 30 * MINUTE_MS;
      } else if (left > 12 * MINUTE_MS) {
        step = 15 * MINUTE_MS;
      } else if (left > 4 * MINUTE_MS) {
        step = 5 * MINUTE_MS;
      }
      // Counted from the line's start, a whole hour in the session's timezone.
      const rounded =
        model.from + Math.round((clock - model.from) / step) * step;
      const near = model.groups.find(
        group => Math.abs(group.ts - rounded) < step / 2 + MINUTE_MS,
      );
      ts = Math.max(first, near?.ts ?? rounded);
    }
    lowest = Math.min(lowest, ts);
    if (shown.at(-1)?.ts !== lowest) {
      shown.push({at: time, ts: lowest});
    }
  }
  return shown;
}

/**
 * The clock's texts. The first is the device's time, since that's the clock
 * the user has just looked at. The night is told in the session's timezone.
 */
function getClockTexts(
  shown: Array<{at: number; ts: Timestamp}>,
  timezone: string,
  deviceTimezone: string,
): Pick<OpeningTimeline, 'clockTexts' | 'clockStarts'> {
  const clockTexts: string[] = [];
  const clockStarts: number[] = [];
  const getReading = (ts: Timestamp) => ts + getUtcOffset(ts, timezone);
  const finalReading = getReading(shown.at(-1)?.ts ?? 0);
  let lastReading = Infinity;
  shown.forEach(({at, ts}, index) => {
    const text = formatTime(ts, index === 0 ? deviceTimezone : timezone);
    // Where the clocks went back that night, an earlier moment reads as a
    // later time. The clock waits there, so that it never seems to go forward,
    // and it doesn't pass the time it has to end on.
    const reading = getReading(ts);
    if (
      text === clockTexts.at(-1) ||
      reading > lastReading ||
      reading < finalReading
    ) {
      return;
    }
    lastReading = reading;
    clockTexts.push(text);
    clockStarts.push(at);
  });
  return {clockTexts, clockStarts};
}

/** The moment a place on the line stands for. */
function getLineTime(axis: RecapLineLayout['axis'], x: number): Timestamp {
  return (
    axis.from +
    ((x - axis.start) / Math.max(1, axis.end - axis.start)) *
      (axis.to - axis.from)
  );
}

/**
 * The drinks counted as the marks are hit, the last mark first. Marks hit at
 * the same moment are counted together.
 */
function getCounts(
  logged: RecapLineLayout['logged'],
  hits: number[],
): Pick<OpeningTimeline, 'counts' | 'countStarts'> {
  const counts: number[] = [];
  const countStarts: number[] = [];
  let count = 0;
  for (let index = logged.length - 1; index >= 0; index--) {
    const hit = hits.at(index) ?? 0;
    count += logged.at(index)?.count ?? 0;
    if (countStarts.at(-1) === hit) {
      counts[counts.length - 1] = count;
    } else {
      counts.push(count);
      countStarts.push(hit);
    }
  }
  return {counts, countStarts};
}

type OpeningNight = {
  /** The line as the first screen shows it */
  model: Pick<RecapLineModel, 'from' | 'to' | 'groups'>;
  layout: Pick<RecapLineLayout, 'axis' | 'logged'>;

  /** The time the recap was opened, and where the device is */
  now: Timestamp;
  deviceTimezone: string;

  /** The session's timezone */
  timezone: string;

  isReducedMotion: boolean;
};

/** Everything the opening of this night does, and when. */
function getOpeningTimeline({
  model,
  layout,
  now,
  deviceTimezone,
  timezone,
  isReducedMotion,
}: OpeningNight): OpeningTimeline {
  const first = model.groups.at(0)?.ts ?? now;
  const drinkCount = layout.logged.reduce((sum, {count}) => sum + count, 0);
  const clock = sampleClock(now, first);

  if (isReducedMotion) {
    return {
      isCalm: true,
      duration: CALM_OPENING_MS,
      now,
      first,
      clock,
      clockStep: CLOCK_STEP,
      edge: CALM.swapStart,
      titleSwap: CALM.swapStart,
      hits: layout.logged.map(() => CALM.swapStart),
      clockTexts: [
        formatTime(now, deviceTimezone),
        formatTime(first, timezone),
      ],
      clockStarts: [0, CALM.clockTurn],
      counts: [drinkCount],
      countStarts: [0],
      isCounting: false,
    };
  }

  // A mark lights up when the marker is where it's drawn, which for one that
  // was merged or moved aside isn't any group's own time. None is hit after
  // the first one, so nothing lights up behind the marker.
  const firstHit = first + FIRST_HIT_EARLY;
  const hits = layout.logged.map(({x}) =>
    getRewindTime(Math.max(firstHit, getLineTime(layout.axis, x)), now, first),
  );
  const edge = getRewindTime(model.to, now, first);

  return {
    isCalm: false,
    duration: OPENING_MS,
    now,
    first,
    clock,
    clockStep: CLOCK_STEP,
    edge,
    titleSwap: Math.max(edge, MIN_TITLE_SWAP),
    hits,
    ...getClockTexts(
      getShownInstants(model, now, first),
      timezone,
      deviceTimezone,
    ),
    ...getCounts(layout.logged, hits),
    isCounting: layout.logged.length > 1,
  };
}

/** A frame of the opening, `time` ms in. At `duration` it's the first screen. */
function getOpeningFrame(
  time: number,
  timeline: OpeningTimeline,
): OpeningFrame {
  'worklet';

  const {clockStarts, countStarts, titleSwap} = timeline;
  const clockIndex = getStepIndex(time, clockStarts);
  const countIndex = getStepIndex(time, countStarts);

  if (timeline.isCalm) {
    const night = getProgress(time, CALM.swapStart, CALM.swapEnd);
    const landing = getProgress(time, CALM.landingStart, CALM_OPENING_MS);
    return {
      kicker: night,
      morning: 1 - night,
      night,
      clock:
        time < CALM.clockTurn
          ? 1 - getProgress(time, CALM.swapStart, CALM.clockOut)
          : getProgress(time, CALM.clockInStart, CALM.clockInEnd),
      clockIndex,
      count: landing,
      countIndex,
      landing,
      landingRise: 0,
    };
  }

  // One out, then the other in, never both.
  const night = getProgress(time, titleSwap - 30, titleSwap + 130);
  const landing = settle(getProgress(time, LANDING_START, OPENING_MS));
  const firstCount = countStarts[0];
  return {
    kicker: night,
    morning: 1 - getProgress(time, titleSwap - 170, titleSwap - 30),
    night,
    clock: 0.62 + 0.38 * getProgress(time, REWIND_END - 520, REWIND_END - 160),
    clockIndex,
    // The count comes in with the first drink it counts, and stays as the
    // first screen's line.
    count: timeline.isCounting
      ? getProgress(time, firstCount, firstCount + 160)
      : landing,
    countIndex,
    landing,
    landingRise: (1 - landing) * LANDING_RISE,
  };
}

/** What the morning sky goes by. It needs no layout, so the frame can have it. */
function getOpeningSky(
  first: Timestamp,
  lineEnd: Timestamp,
  now: Timestamp,
  isReducedMotion: boolean,
): OpeningSky {
  // Gone when the evening's line is in place. A night that ended shortly
  // before the recap still gets a morning that fades.
  const wholeAt = now - DAWN_HOLD;
  return {
    isCalm: isReducedMotion,
    clock: sampleClock(now, first),
    clockStep: CLOCK_STEP,
    goneAt: Math.min(lineEnd, wholeAt - DAWN_MIN_FADE),
    wholeAt,
  };
}

/** How much of the morning sky shows `time` ms into the opening, from 0 to 1. */
function getOpeningDawn(time: number, sky: OpeningSky): number {
  'worklet';

  if (sky.isCalm) {
    return 1 - getProgress(time, CALM.swapStart, CALM.swapEnd);
  }
  return getProgress(
    getClockAt(time, sky.clock, sky.clockStep),
    sky.goneAt,
    sky.wholeAt,
  );
}

/**
 * What the line of the evening needs to draw the opening. The recap as a whole
 * fades in, so the line doesn't fade again, except with reduced motion, where
 * it comes with the night.
 */
function getLineOpening(
  timeline: OpeningTimeline,
): Omit<EveningLineOpening, 'time'> {
  if (timeline.isCalm) {
    return {fadeIn: {start: CALM.swapStart, end: CALM.swapEnd}};
  }
  const {duration, now, clock, clockStep, hits} = timeline;
  return {
    fadeIn: {start: -1, end: 0},
    rewind: {duration, now, clock, clockStep, hits},
  };
}

export {
  CALM_OPENING_MS,
  getLineOpening,
  getOpeningDawn,
  getOpeningFrame,
  getOpeningSky,
  getOpeningTimeline,
  getStepIndex,
  OPENING_MS,
};
export type {OpeningFrame, OpeningNight, OpeningSky, OpeningTimeline};
