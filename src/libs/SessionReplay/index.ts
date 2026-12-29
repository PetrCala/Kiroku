import type {SharedValue} from 'react-native-reanimated';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

/**
 * The session replay (docs/session-replay.md): a session's page arrives empty
 * and the night plays once on its number block. The strip fills block by block,
 * the units count up and the drink counts follow.
 *
 * All of it is worked out once per play, here, from the session's numbers
 * (`getSessionReplayTimeline`). A frame is then a pure function of the time
 * since the play began (`getSessionReplayFrame`, `getBlockGrowth`), so it can
 * be drawn on the UI thread, ended early and tested.
 */

// Plain numbers of this module's own: a worklet takes along whatever it names,
// and naming `CONST` would take all of it to the UI thread.
const {PLAY_BASE, PLAY_PER_DRINK, PLAY_MAX, GROW, CLOCK_STEP} =
  CONST.SESSION_REPLAY;

/** One block of the strip landing. */
type SessionReplayStep = {
  /** Milliseconds into the play at which this block starts to land */
  at: number;

  /** The number shown from then on: the units that have landed */
  units: number;

  /**
   * The drink counts shown from then on, in the order of
   * `numbers.drinkCounts`. 0 means hidden.
   */
  counts: number[];
};

/**
 * What the play of a timed night knows about the night
 * (docs/session-replay.md, 8): enough for its clock and for its line to be
 * drawn from the play's one clock. Times of the night are ms since the epoch,
 * moments of the play ms into it.
 */
type SessionReplayNight = {
  /** The session's own, which the clock tells its times in */
  timezone: string;

  /** The night's first drink and its last */
  from: number;
  to: number;

  /**
   * When the play gets to the last drink: when its block starts to land, or
   * for drinks after the last block's, by the end of the play.
   */
  toAt: number;

  /**
   * Its groups of drinks, in the order of the night: when the first drink of
   * each was had (`ts`) and when the play gets there (`at`), which is when
   * that drink's block starts to land.
   */
  groups: Array<{ts: number; at: number}>;
};

/**
 * A photo of a timed night's play (docs/session-replay.md, 9): one on the top
 * of the page whose time lies on the night, from its first drink to its end.
 */
type SessionReplayPhoto = {
  /** The photo's id, as the top of the page has it */
  id: string;

  /**
   * When the play gets to the photo's time, in ms, read off the blocks the
   * way a group's moment is: its tile on the line comes in then.
   */
  at: number;

  /**
   * Whether it steps in on the top of the page. Every photo does but the
   * first one there, which is there from the start.
   */
  steps: boolean;
};

/** Everything a play does, and when. Numbers and arrays only. */
type SessionReplayTimeline = {
  /** The whole play in ms */
  duration: number;

  /**
   * One per block of `numbers.drinkBlocks`, in the same order, each landing
   * no earlier than the one before it.
   */
  steps: SessionReplayStep[];

  /** A timed night's (`getNightReplayTimeline`). A plain night has none. */
  night?: SessionReplayNight;

  /**
   * A timed night's photos on the night, in the order of the top of the
   * page (`getNightReplayTimeline`). Left out when there are none, and on a
   * plain night.
   */
  photos?: SessionReplayPhoto[];
};

/** What the number row shows at one moment of a play. */
type SessionReplayFrame = {
  /** How many blocks have started to land */
  landed: number;

  /** The number, 0 before the first block */
  units: number;

  /** The drink counts, in the order of `numbers.drinkCounts`. 0 means hidden. */
  counts: number[];
};

/**
 * What a piece of a session's page draws a play from. A piece that never gets
 * one draws what it always drew. One that has it keeps it after the play, with
 * the clock at the end, which draws the same thing.
 */
type SessionReplayDrive = {
  /**
   * Milliseconds since the play began. It runs evenly on the UI thread from 0
   * to `timeline.duration`, stands at 0 while the page is still arriving, and
   * at or past the end once the block rests.
   */
  time: SharedValue<number>;

  timeline: SessionReplayTimeline;
};

/**
 * A night's play, or `undefined` when there's nothing to play: fewer than two
 * blocks, or a blackout, whose strip is one line.
 *
 * A step is a block of the strip as it's drawn at rest, so half a drink is a
 * step and a night past 48 drinks plays its merged blocks. The last step is
 * the settled block exactly: `numbers.units` and the counts of
 * `numbers.drinkCounts`, whatever the blocks' own sums float to. The steps
 * before it show what has landed so far, to two decimals like the session's
 * own number: half a drink brings half a unit and half a count.
 *
 * @param lands - when each block starts to land, in ms, one per block and never
 *   going back. Left out, the blocks land at an even pace.
 */
function getSessionReplayTimeline(
  numbers: SessionNumbers,
  lands?: number[],
): SessionReplayTimeline | undefined {
  const {drinkBlocks, drinkCounts, blockDrinks} = numbers;
  const blockCount = drinkBlocks.length;
  if (numbers.isBlackout || blockCount < 2) {
    return undefined;
  }

  const duration = Math.min(PLAY_MAX, PLAY_BASE + PLAY_PER_DRINK * blockCount);
  // The last block starts early enough to have landed when the play ends.
  const lastLand = duration - GROW;
  const last = blockCount - 1;
  const ownLands = lands?.length === blockCount ? lands : undefined;
  const settledCounts = drinkCounts.map(({count}) => count);

  let unitsSoFar = 0;
  const countsSoFar = drinkCounts.map(() => 0);
  const steps = drinkBlocks.map((block, index): SessionReplayStep => {
    unitsSoFar += block.units;
    const drinks = blockDrinks?.at(index);
    if (drinks) {
      drinkCounts.forEach(({key}, type) => {
        countsSoFar[type] += drinks[key] ?? 0;
      });
    }
    const isLast = index === last;
    return {
      at: ownLands?.at(index) ?? (index / last) * lastLand,
      units: isLast ? numbers.units : roundToTwoDecimalPlaces(unitsSoFar),
      // Numbers that don't say which drinks a block stands for show the
      // counts whole from the first block on.
      counts:
        isLast || !blockDrinks
          ? settledCounts
          : countsSoFar.map(roundToTwoDecimalPlaces),
    };
  });

  return {duration, steps};
}

/**
 * How many blocks have started to land `time` ms into a play. A block has
 * once its moment has passed, so at 0 none has, and that is the empty frame.
 */
function getLandedCount(time: number, timeline: SessionReplayTimeline): number {
  'worklet';

  const {steps, duration} = timeline;
  if (time >= duration) {
    return steps.length;
  }
  let landed = 0;
  while (landed < steps.length && steps[landed].at < time) {
    landed += 1;
  }
  return landed;
}

/**
 * The time of a timed night `time` ms into its play, in ms since the epoch, or
 * `undefined` at rest and on a plain night.
 *
 * It runs from the first drink to the last and is at each group's first drink
 * when that drink's block starts to land, in between at an even pace. So a
 * round of drinks at once holds it while its blocks land one after another,
 * and it's at the last drink from the last block's landing (`toAt`) until the
 * play rests. Whatever moves with the night (the clock, the marker on its line)
 * moves with this.
 */
function getSessionReplayClock(
  time: number,
  timeline: SessionReplayTimeline,
): number | undefined {
  'worklet';

  const {night, duration} = timeline;
  if (!night || time >= duration) {
    return undefined;
  }
  let fromAt = 0;
  let fromTs = night.from;
  for (let index = 0; index <= night.groups.length; index++) {
    const group = night.groups[index];
    const toAt = group ? group.at : night.toAt;
    const toTs = group ? group.ts : night.to;
    if (time < toAt) {
      return fromTs + ((time - fromAt) / (toAt - fromAt)) * (toTs - fromTs);
    }
    // A group the play gets to together with the one before it moves the
    // clock on at once.
    fromAt = toAt;
    fromTs = toTs;
  }
  return night.to;
}

/**
 * A timed night's clock as it's shown `time` ms into its play: its time down
 * to a step of `CLOCK_STEP`, or `undefined` at rest and on a plain night,
 * where the duration stands. It changes far more often than the row does, so
 * it isn't part of the row's frame: what shows it is drawn again by itself.
 */
function getSessionReplayClockStep(
  time: number,
  timeline: SessionReplayTimeline,
): number | undefined {
  'worklet';

  const clock = getSessionReplayClock(time, timeline);
  return clock === undefined
    ? undefined
    : Math.floor(clock / CLOCK_STEP) * CLOCK_STEP;
}

/**
 * The number row `time` ms into a play. The number and the counts are those of
 * the last block that has started to land. Before the first one the number is
 * 0 and every count is hidden, and from `duration` on it's the settled block.
 *
 * Whatever the row shows during a play comes from here, and from nowhere else.
 */
function getSessionReplayFrame(
  time: number,
  timeline: SessionReplayTimeline,
): SessionReplayFrame {
  'worklet';

  const {steps} = timeline;
  const landed = getLandedCount(time, timeline);
  if (landed === 0) {
    return {landed, units: 0, counts: (steps[0]?.counts ?? []).map(() => 0)};
  }
  const step = steps[landed - 1];
  return {landed, units: step.units, counts: step.counts};
}

/**
 * Whether two frames show the same row. The row is drawn again only when
 * they don't, which is when a block starts to land.
 */
function isSameSessionReplayFrame(
  a: SessionReplayFrame,
  b: SessionReplayFrame,
): boolean {
  'worklet';

  if (
    a.landed !== b.landed ||
    a.units !== b.units ||
    a.counts.length !== b.counts.length
  ) {
    return false;
  }
  for (let index = 0; index < a.counts.length; index++) {
    if (a.counts[index] !== b.counts[index]) {
      return false;
    }
  }
  return true;
}

/**
 * How much of a block shows `time` ms into a play, from 0 to 1: it grows from
 * its left edge over `GROW` ms from its `at`, easing out. A block the timeline
 * doesn't know is whole, as it is at rest.
 */
function getBlockGrowth(
  time: number,
  timeline: SessionReplayTimeline,
  index: number,
): number {
  'worklet';

  const step = timeline.steps[index];
  if (!step || time >= timeline.duration) {
    return 1;
  }
  const progress = Math.max(0, Math.min(1, (time - step.at) / GROW));
  const left = 1 - progress;
  return 1 - left * left * left;
}

/**
 * How much of the strip's width shows `time` ms into a play, from 0 to 1: each
 * block's share of the width times how far it has grown. The strip uncovers
 * itself up to there, from the left, which draws every block growing from its
 * left edge with one moving view instead of one for each block.
 *
 * From `duration` on it's all of the strip, the part past the last block too,
 * so a strip at rest is uncovered whole.
 *
 * @param shares - each block's share of the strip's width, from 0 to 1
 */
function getRevealedShare(
  time: number,
  timeline: SessionReplayTimeline,
  shares: number[],
): number {
  'worklet';

  if (time >= timeline.duration) {
    return 1;
  }
  let revealed = 0;
  for (let index = 0; index < shares.length; index++) {
    revealed += shares[index] * getBlockGrowth(time, timeline, index);
  }
  return Math.min(1, revealed);
}

export {
  getBlockGrowth,
  getRevealedShare,
  getSessionReplayClock,
  getSessionReplayClockStep,
  getSessionReplayFrame,
  getSessionReplayTimeline,
  isSameSessionReplayFrame,
};
export type {
  SessionReplayDrive,
  SessionReplayFrame,
  SessionReplayNight,
  SessionReplayPhoto,
  SessionReplayStep,
  SessionReplayTimeline,
};
