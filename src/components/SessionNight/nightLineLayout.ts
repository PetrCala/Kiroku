import {getLineX} from '@components/MorningRecap/lineLayout';
import type {RecapLineAxis} from '@components/MorningRecap/lineLayout';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import {getNightPhotos} from '@libs/SessionReplay/night';
import type {NightPhotoTime, SessionNight} from '@libs/SessionReplay/night';
import {getTimeOfDay, setTimeOfDay} from '@libs/ZonedTime';
import variables from '@styles/variables';
import type {DrinkKey} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

/**
 * Where everything on the line of a timed night sits (docs/session-replay.md,
 * 8.3), in points from the line's left end. Whole hours along it, the drinks
 * standing at their times and the line in the colours of the levels the night
 * reached. The recap's line is its relative and lends it `getLineX`.
 */

const HOUR = 60 * 60 * 1000;

/** Every how many hours a label can stand */
const LABEL_STEPS = [1, 2, 3, 4, 6, 12];

// The text sizes here never change, so estimated widths are enough.
const HOUR_CHARACTER_WIDTH = 7;
const COUNT_CHARACTER_WIDTH = 7;

/** The least that's left free between two hour labels, and between two marks */
const MIN_LABEL_SPACE = 8;
const MIN_MARK_SPACE = 4;

/** The night's whole hours: the one at or before its first drink to the one at or after its end. */
type NightLineHours = {
  from: Timestamp;
  to: Timestamp;

  /** Every whole hour from `from` to `to`, both included */
  hours: Timestamp[];
};

type NightLineHour = {
  ts: Timestamp;
  x: number;

  /** Left out where it would touch the one before it. The tick is always there. */
  label?: string;
};

/** One drink or several too close to draw apart. */
type NightLineMark = {
  key: string;

  /** Its middle, where its first drink stands */
  x: number;

  /** The groups it stands for: indexes in the night's `groups`, both included */
  firstGroup: number;
  lastGroup: number;

  /** How many drinks it stands for */
  drinkCount: number;

  /** What it says beside its icon when it stands for more than one drink: "3" */
  countText?: string;

  /** The type of its first drink, whose icon it shows */
  drinkKey: DrinkKey;
};

/** A stretch of the line in the colour of the level the night had reached. */
type NightLineLevel = {
  x: number;
  width: number;
  color: string;
};

/** A photo standing over the line at its time. */
type NightLineTile = {
  /** The photo's id */
  id: string;

  /** Its middle, where the photo's time is */
  x: number;
};

type NightLineLayout = {
  width: number;
  axis: RecapLineAxis;
  hours: NightLineHour[];
  marks: NightLineMark[];
  levels: NightLineLevel[];
};

/**
 * Where the photos of the night stand (docs/session-replay.md, 9.4), in the
 * order they're given in. Each is at its own time, also where two lie over
 * each other. A photo whose time isn't on the night has no tile.
 */
function getNightLineTiles(
  night: SessionNight,
  photos: readonly NightPhotoTime[],
  axis: RecapLineAxis,
): NightLineTile[] {
  return getNightPhotos(night, photos).map(({id, ts}) => ({
    id,
    x: getLineX(axis, ts),
  }));
}

function getNightLineHours(night: SessionNight): NightLineHours {
  const {first, end, timezone} = night;
  let from = setTimeOfDay(
    first,
    timezone,
    getTimeOfDay(first, timezone).hours,
    0,
  );
  // The hour the clock shows twice: `setTimeOfDay` answers with the first one.
  from += Math.floor((first - from) / HOUR) * HOUR;
  const hourCount = Math.max(1, Math.ceil((end - from) / HOUR));
  return {
    from,
    to: from + hourCount * HOUR,
    hours: Array.from(
      {length: hourCount + 1},
      (_, index) => from + index * HOUR,
    ),
  };
}

/** Every how many hours a label stands, so that no two touch. */
function getLabelStep(
  labels: Array<string | undefined>,
  hourWidth: number,
): number {
  const longest = Math.max(0, ...labels.map(label => label?.length ?? 0));
  const needed = longest * HOUR_CHARACTER_WIDTH + MIN_LABEL_SPACE;
  return (
    LABEL_STEPS.find(step => step * hourWidth >= needed) ??
    Math.max(1, labels.length)
  );
}

function getCountText(drinkCount: number): string | undefined {
  return drinkCount > 1
    ? String(roundToTwoDecimalPlaces(drinkCount))
    : undefined;
}

/** How far a mark reaches to the right of its middle, with its count. */
function getRightReach(mark: NightLineMark): number {
  const {sessionNightMarkSize, sessionNightCountOffset} = variables;
  const own = sessionNightMarkSize / 2;
  return mark.countText
    ? Math.max(
        own,
        sessionNightCountOffset + mark.countText.length * COUNT_CHARACTER_WIDTH,
      )
    : own;
}

/**
 * Marks for the groups. Groups too close to draw apart share the mark of the
 * first of them, which stands at its own time and counts all their drinks. It
 * depends on the night and the width only, never on how far a play has got.
 */
function getMarks(night: SessionNight, axis: RecapLineAxis): NightLineMark[] {
  let marks = night.groups.map((group, index): NightLineMark => ({
    key: `group-${index}`,
    x: getLineX(axis, group.ts),
    firstGroup: index,
    lastGroup: index,
    drinkCount: group.drinkCount,
    countText: getCountText(group.drinkCount),
    drinkKey: group.drinkKey,
  }));
  // A mark that takes in its neighbour can grow a count, which then needs
  // more room, so it goes round until nothing moves.
  let isMerged = true;
  while (isMerged) {
    isMerged = false;
    const merged: NightLineMark[] = [];
    for (const mark of marks) {
      const before = merged.at(-1);
      const distance =
        before &&
        getRightReach(before) +
          variables.sessionNightMarkSize / 2 +
          MIN_MARK_SPACE;
      if (before && distance !== undefined && mark.x - before.x < distance) {
        const drinkCount = before.drinkCount + mark.drinkCount;
        merged[merged.length - 1] = {
          ...before,
          lastGroup: mark.lastGroup,
          drinkCount,
          countText: getCountText(drinkCount),
        };
        isMerged = true;
      } else {
        merged.push(mark);
      }
    }
    marks = merged;
  }
  return marks;
}

function getLevels(night: SessionNight, axis: RecapLineAxis): NightLineLevel[] {
  return night.levels.map(({from, color}, index) => {
    const x = getLineX(axis, from);
    const to = night.levels.at(index + 1)?.from ?? night.end;
    return {x, width: Math.max(0, getLineX(axis, to) - x), color};
  });
}

/**
 * Where everything on a timed night's line sits in a line this wide.
 *
 * @param formatHour - the label of a whole hour, "21:00"
 */
function getNightLineLayout(
  night: SessionNight,
  width: number,
  formatHour: (ts: Timestamp) => string | undefined,
): NightLineLayout {
  const {from, to, hours} = getNightLineHours(night);
  const padding = variables.sessionNightLinePadding;
  const axis: RecapLineAxis = {
    from,
    to,
    start: padding,
    end: Math.max(padding, width - padding),
  };
  // The night the clocks go back shows one hour twice. Its second tick has no
  // label, so the line doesn't say "02:00" twice.
  const labels = hours.map((ts, index) => {
    const label = formatHour(ts);
    return index > 0 && label === formatHour(hours[index - 1])
      ? undefined
      : label;
  });
  const step = getLabelStep(
    labels,
    (axis.end - axis.start) / Math.max(1, hours.length - 1),
  );
  return {
    width,
    axis,
    hours: hours.map((ts, index) => ({
      ts,
      x: getLineX(axis, ts),
      label: index % step === 0 ? labels.at(index) : undefined,
    })),
    marks: getMarks(night, axis),
    levels: getLevels(night, axis),
  };
}

export {getNightLineHours, getNightLineLayout, getNightLineTiles};
export type {
  NightLineHour,
  NightLineHours,
  NightLineLayout,
  NightLineLevel,
  NightLineMark,
  NightLineTile,
};
