import variables from '@styles/variables';
import type {DrinkKey} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {
  RecapHour,
  RecapLineAdded,
  RecapLineGroup,
  RecapLineModel,
  RecapStretch,
} from './types';

/** The sizes that depend on how wide the recap is, in points */
type RecapLineMetrics = {
  markSize: number;
  iconSize: number;

  /** From the line's ends to its first and last hour */
  padding: number;

  /** From the last drink to the outer edge of the cap */
  capOffset: number;

  /** Whether the numbers, the dashes and the band are the smaller ones too */
  isSmall: boolean;
};

/** Turns a time into a place on the line. */
type RecapLineAxis = {
  /** The line's first and last hour... */
  from: Timestamp;
  to: Timestamp;

  /** ...and where they sit, in points from the line's left end */
  start: number;
  end: number;
};

type RecapLineHour = {
  ts: Timestamp;
  x: number;

  /** Left out where it would touch the one before it. The tick is always there. */
  label?: string;
};

/** A mark for one group of logged drinks, or for several too close to draw apart. */
type RecapLoggedMark = {
  key: string;

  /** Its middle */
  x: number;

  /** The groups it stands for: indexes in the model's `groups`, both included */
  firstGroup: number;
  lastGroup: number;

  /** How many drinks it stands for */
  count: number;

  /** The drink's type, when it stands for one drink. Otherwise it shows `count`. */
  drinkKey?: DrinkKey;

  /** Whether the night hasn't got to it yet */
  isDot: boolean;
  isCurrent: boolean;
};

/** A mark for one added drink, or a pill for several. */
type RecapAddedMark = {
  /** The same for as long as it stands for the same drink, or for a pill in the same stretch */
  key: string;

  /** Its middle */
  x: number;
  width: number;

  /** The added drinks it stands for */
  ids: string[];

  /** The drink's type, when it stands for one drink */
  drinkKey?: DrinkKey;

  /** What a pill says: "3", or "+4" when it stands beside the last drink */
  label?: string;

  isDot: boolean;
};

/** The stretch being asked about. */
type RecapLineBand = {
  x: number;
  width: number;

  /** Whether it runs to the line's end and fades out there */
  isOpen: boolean;
};

/** The night from its first drink to its end. */
type RecapLineSpan = {
  x: number;

  /** Up to the outer edge of the cap */
  width: number;

  isVisible: boolean;
};

type RecapLineLayout = {
  width: number;
  metrics: RecapLineMetrics;
  axis: RecapLineAxis;
  hours: RecapLineHour[];

  /** The hours past the line's end, which only the opening shows */
  hoursUntilNow: RecapLineHour[];

  logged: RecapLoggedMark[];
  added: RecapAddedMark[];
  band?: RecapLineBand;
  span: RecapLineSpan;
};

/** Up to this many hours, each one has its label. */
const MAX_HOURS_LABELLED_EACH = 8;

/** Every how many hours a label can stand */
const LABEL_STEPS = [1, 2, 3, 4, 6, 12];

/** The least that's left free between two marks */
const MIN_MARK_SPACE = 1;

/** What's left free around an added mark where there's a choice */
const ADDED_MARK_SPACE = 3;

/** The least that's left free between two hour labels */
const MIN_LABEL_SPACE = 6;

// The text sizes here never change, so estimated widths are enough.
const HOUR_CHARACTER_WIDTH = 7;
const PILL_CHARACTER_WIDTH = 7.5;
const PILL_SMALL_CHARACTER_WIDTH = 7;

function getLineMetrics(containerWidth: number): RecapLineMetrics {
  if (containerWidth <= variables.recapSmallWidthBreakpoint) {
    return {
      markSize: 18,
      iconSize: 11,
      padding: 14,
      capOffset: 14,
      isSmall: true,
    };
  }
  const isMedium = containerWidth <= variables.recapMediumWidthBreakpoint;
  return {
    markSize: isMedium ? 20 : 24,
    iconSize: isMedium ? 12 : 13,
    padding: 20,
    capOffset: isMedium ? 16 : 18,
    isSmall: false,
  };
}

/** How wide the line is in a recap of this width. */
function getLineWidth(containerWidth: number): number {
  const margin =
    containerWidth <= variables.recapSmallWidthBreakpoint
      ? variables.recapLineMarginSmall
      : variables.recapLineMargin;
  return containerWidth - 2 * margin;
}

/** Where a time sits on the line. Goes on past the line's end. */
function getLineX(axis: RecapLineAxis, ts: Timestamp): number {
  'worklet';

  const progress = (ts - axis.from) / Math.max(1, axis.to - axis.from);
  return axis.start + progress * (axis.end - axis.start);
}

/** Every how many hours a label stands, so that no two touch. */
function getLabelStep(
  hours: RecapHour[],
  hourCount: number,
  hourWidth: number,
): number {
  const longest = Math.max(0, ...hours.map(({label}) => label.length));
  const needed = longest * HOUR_CHARACTER_WIDTH + MIN_LABEL_SPACE;
  return (
    LABEL_STEPS.find(
      step =>
        (step > 1 || hourCount <= MAX_HOURS_LABELLED_EACH) &&
        step * hourWidth >= needed,
    ) ?? hourCount
  );
}

type GroupRange = {first: number; last: number};

/**
 * Which groups share a mark. Only neighbours too close to draw apart do.
 *
 * A mark takes as few groups as it can while everything after it still has
 * room for at least one more. So the first group keeps a mark of its own
 * whenever that's possible, and the mark with its icon matches the first screen.
 *
 * It depends on the night and the width only, never on how far the night has
 * got, so no mark changes what it stands for during the walk.
 */
function mergeGroups(
  xs: number[],
  asked: Set<number>,
  distance: number,
): GroupRange[] {
  const middle = (first: number, last: number) =>
    ((xs.at(first) ?? 0) + (xs.at(last) ?? 0)) / 2;

  // Runs of groups that are too close to each other. Two runs never need to
  // share a mark, and neither do the two sides of a gap that's asked about:
  // the drinks added there go between them.
  const runs: GroupRange[] = [];
  xs.forEach((x, index) => {
    const run = runs.at(-1);
    const isClose = !!run && x - (xs.at(index - 1) ?? 0) < distance;
    if (run && isClose && !asked.has(index - 1)) {
      run.last = index;
    } else {
      runs.push({first: index, last: index});
    }
  });

  return runs.flatMap(run => {
    const marks: GroupRange[] = [];
    let first = run.first;
    let previous = -Infinity;
    for (let last = first; last <= run.last; last++) {
      const x = middle(first, last);
      const hasRoom = x - previous >= distance;
      const isRestFine =
        last === run.last || middle(last + 1, run.last) - x >= distance;
      if (hasRoom && isRestFine) {
        marks.push({first, last});
        previous = x;
        first = last + 1;
      }
    }
    return marks;
  });
}

/**
 * Moves marks aside where two are closer than they should be, by as little as
 * possible in total, and keeps them between `min` and `max`.
 */
function spreadOut(
  xs: number[],
  distances: number[],
  min: number,
  max: number,
): number[] {
  // With the distances taken off, "far enough apart" is the same as "in
  // order". Neighbours that aren't in order meet at their average.
  let total = 0;
  const offsets = xs.map((_, index) => {
    total += index > 0 ? (distances.at(index - 1) ?? 0) : 0;
    return total;
  });
  const blocks: Array<{sum: number; count: number}> = [];
  xs.forEach((x, index) => {
    let block = {sum: x - (offsets.at(index) ?? 0), count: 1};
    let before = blocks.at(-1);
    while (before && before.sum / before.count > block.sum / block.count) {
      block = {
        sum: before.sum + block.sum,
        count: before.count + block.count,
      };
      blocks.pop();
      before = blocks.at(-1);
    }
    blocks.push(block);
  });
  return blocks
    .flatMap(({sum, count}) => Array<number>(count).fill(sum / count))
    .map(
      (x, index) =>
        Math.max(min, Math.min(max - total, x)) + (offsets.at(index) ?? 0),
    );
}

function getLoggedMarks(
  model: RecapLineModel,
  axis: RecapLineAxis,
  width: number,
  metrics: RecapLineMetrics,
): RecapLoggedMark[] {
  const {groups, stretches, reachedGroup, hasCurrentGroup} = model;
  const distance = metrics.markSize + MIN_MARK_SPACE;
  const asked = new Set(
    stretches
      .filter(({type}) => type === 'gap')
      .map(({afterGroup}) => afterGroup),
  );
  const groupXs = groups.map(({ts}) => getLineX(axis, ts));
  const ranges = mergeGroups(groupXs, asked, distance);

  // On a long night, 90 minutes can be too little room for a mark between two
  // others. The two make that room from the start, so that nothing moves aside
  // when a drink is added there. It's rarely more than a few points.
  const xs = spreadOut(
    ranges.map(
      ({first, last}) =>
        ((groupXs.at(first) ?? 0) + (groupXs.at(last) ?? 0)) / 2,
    ),
    ranges.slice(0, -1).map(({last}) => distance * (asked.has(last) ? 2 : 1)),
    metrics.markSize / 2,
    width - metrics.capOffset - distance,
  );

  return ranges.map(({first, last}, index) => {
    const keys = groups
      .slice(first, last + 1)
      .flatMap((group: RecapLineGroup) => group.keys);
    return {
      key: `group-${first}`,
      x: xs.at(index) ?? 0,
      firstGroup: first,
      lastGroup: last,
      count: keys.length,
      drinkKey: keys.length === 1 ? keys.at(0) : undefined,
      isDot: first > reachedGroup,
      isCurrent:
        hasCurrentGroup && first <= reachedGroup && reachedGroup <= last,
    };
  });
}

/** What the added marks of one stretch have in common */
type StretchRoom = {
  /** The middles of the marks on both sides */
  left: number;
  right: number;

  pillKey: string;

  /** Whether the pill's number comes on top of the mark beside it: "+4" */
  isPlus: boolean;

  isDot: boolean;
  metrics: RecapLineMetrics;
};

function getPillWidth(label: string, metrics: RecapLineMetrics): number {
  const {isSmall, markSize} = metrics;
  const characterWidth = isSmall
    ? PILL_SMALL_CHARACTER_WIDTH
    : PILL_CHARACTER_WIDTH;
  return Math.max(
    markSize,
    Math.ceil(label.length * characterWidth + (isSmall ? 8 : 11)),
  );
}

function getSingleMark(
  drink: RecapLineAdded,
  x: number,
  {isDot, metrics}: StretchRoom,
): RecapAddedMark {
  return {
    key: `added-${drink.id}`,
    x,
    width: metrics.markSize,
    ids: [drink.id],
    drinkKey: drink.key,
    isDot,
  };
}

function getPill(
  drinks: RecapLineAdded[],
  x: number,
  maxWidth: number,
  {pillKey, isPlus, isDot, metrics}: StretchRoom,
): RecapAddedMark {
  const label = `${isPlus ? '+' : ''}${drinks.length}`;
  return {
    key: pillKey,
    x,
    width: Math.max(
      metrics.markSize,
      Math.min(maxWidth, getPillWidth(label, metrics)),
    ),
    ids: drinks.map(({id}) => id),
    label,
    isDot,
  };
}

/** Marks for these drinks between two others: one each if they fit, or a pill. */
function placeBetween(
  drinks: RecapLineAdded[],
  axis: RecapLineAxis,
  room: StretchRoom,
): RecapAddedMark[] {
  const {left, right, metrics} = room;
  const distance = metrics.markSize + ADDED_MARK_SPACE;
  const middle = (left + right) / 2;
  const min = Math.min(middle, left + distance);
  const max = Math.max(middle, right - distance);

  const xs = drinks.map(({ts}) => getLineX(axis, ts));
  const firstX = xs.at(0) ?? middle;
  const lastX = xs.at(-1) ?? middle;
  const single = drinks.length === 1 ? drinks.at(0) : undefined;
  if (single) {
    return [getSingleMark(single, Math.max(min, Math.min(max, firstX)), room)];
  }

  const fits =
    firstX >= min &&
    lastX <= max &&
    xs.every(
      (x, index) => index === 0 || x - (xs.at(index - 1) ?? 0) >= distance,
    );
  if (fits) {
    return drinks.map((drink, index) =>
      getSingleMark(drink, xs.at(index) ?? middle, room),
    );
  }

  // The times are rough, so marks that don't fit at their times but do fit
  // side by side stand side by side, around the middle of those times.
  const length = (drinks.length - 1) * distance;
  if (length <= max - min) {
    const start = Math.max(
      min,
      Math.min(max - length, (firstX + lastX) / 2 - length / 2),
    );
    return drinks.map((drink, index) =>
      getSingleMark(drink, start + index * distance, room),
    );
  }

  const maxWidth = right - left - metrics.markSize - 2 * MIN_MARK_SPACE;
  return [getPill(drinks, middle, maxWidth, room)];
}

/**
 * Marks for the drinks after the last logged one. The last of them always has
 * its own time, right before the cap. The others stand between it and the
 * last logged drink.
 */
function placeAfter(
  drinks: RecapLineAdded[],
  axis: RecapLineAxis,
  room: Omit<StretchRoom, 'right'>,
): RecapAddedMark[] {
  const last = drinks.at(-1);
  if (!last) {
    return [];
  }
  const {left, metrics} = room;
  const {markSize, capOffset} = metrics;
  const rest = drinks.slice(0, -1);
  // Its own time, unless that would put it over the last logged drink.
  const lastX = Math.max(
    getLineX(axis, last.ts),
    left + markSize + MIN_MARK_SPACE,
  );
  const lastRoom = {...room, right: lastX};
  const lastMark = getSingleMark(last, lastX, lastRoom);
  if (rest.length === 0) {
    return [lastMark];
  }

  const restMarks = placeBetween(rest, axis, lastRoom);
  const widest = Math.max(
    ...restMarks.map(({ids, label = ''}) =>
      ids.length > 1 ? getPillWidth(label, metrics) : markSize,
    ),
  );
  if (lastX - left >= markSize + widest + 2 * MIN_MARK_SPACE) {
    return [...restMarks, lastMark];
  }
  // A long night leaves no room between the two: one pill for all of them.
  const maxWidth = 2 * (capOffset - variables.recapCapWidth - MIN_MARK_SPACE);
  return [getPill(drinks, lastX, maxWidth, {...lastRoom, isPlus: false})];
}

/** The marks on both sides of a stretch. The one after the last drink has none on its right. */
function getStretchSides(
  stretch: RecapStretch,
  logged: RecapLoggedMark[],
): {left?: RecapLoggedMark; right?: RecapLoggedMark} {
  const index = logged.findIndex(
    ({lastGroup}) => lastGroup >= stretch.afterGroup,
  );
  return {
    left: logged.at(index),
    right: stretch.type === 'gap' ? logged.at(index + 1) : undefined,
  };
}

function getAddedMarks(
  model: RecapLineModel,
  axis: RecapLineAxis,
  logged: RecapLoggedMark[],
  metrics: RecapLineMetrics,
): RecapAddedMark[] {
  return model.stretches.flatMap((stretch, index) => {
    const drinks = model.added
      .filter(drink => drink.stretch === index)
      .sort((a, b) => a.ts - b.ts);
    const {left, right} = getStretchSides(stretch, logged);
    if (drinks.length === 0 || !left) {
      return [];
    }
    const room = {
      left: left.x,
      pillKey: `pill-${index}`,
      isPlus: stretch.type === 'after',
      isDot: index >= model.reachedStretch,
      metrics,
    };
    return right
      ? placeBetween(drinks, axis, {...room, right: right.x})
      : placeAfter(drinks, axis, room);
  });
}

function getBand(
  model: RecapLineModel,
  logged: RecapLoggedMark[],
  width: number,
): RecapLineBand | undefined {
  const stretch =
    model.askedStretch === undefined
      ? undefined
      : model.stretches.at(model.askedStretch);
  if (!stretch) {
    return undefined;
  }
  const {left, right} = getStretchSides(stretch, logged);
  const x = left?.x ?? 0;
  return {x, width: (right?.x ?? width) - x, isOpen: !right};
}

function getSpan(
  model: RecapLineModel,
  axis: RecapLineAxis,
  logged: RecapLoggedMark[],
  added: RecapAddedMark[],
  metrics: RecapLineMetrics,
): RecapLineSpan {
  const x = logged.at(0)?.x ?? axis.start;
  // It's worked out before it shows as well, so that it fades in at its place.
  const end =
    model.end ??
    Math.max(model.from, ...[...model.groups, ...model.added].map(d => d.ts));
  const lastX = Math.max(
    getLineX(axis, end),
    ...[...logged, ...added].map(mark => mark.x),
  );
  return {
    x,
    width: lastX + metrics.capOffset - x,
    isVisible: model.end !== undefined,
  };
}

/**
 * Where everything on the line of the evening sits, in points from its left
 * end. The recap's width decides how big the marks are.
 */
function getLineLayout(
  model: RecapLineModel,
  width: number,
  containerWidth: number,
): RecapLineLayout {
  const metrics = getLineMetrics(containerWidth);
  const axis: RecapLineAxis = {
    from: model.from,
    to: model.to,
    start: metrics.padding,
    end: width - metrics.padding,
  };

  const allHours = [...model.hours, ...model.hoursUntilNow];
  const hourCount = Math.max(1, model.hours.length - 1);
  const step = getLabelStep(
    allHours,
    hourCount,
    (axis.end - axis.start) / hourCount,
  );
  const placedHours = allHours.map(({ts, label}, index) => ({
    ts,
    x: getLineX(axis, ts),
    label: index % step === 0 ? label : undefined,
  }));

  const logged = getLoggedMarks(model, axis, width, metrics);
  const added = getAddedMarks(model, axis, logged, metrics);
  return {
    width,
    metrics,
    axis,
    hours: placedHours.slice(0, model.hours.length),
    hoursUntilNow: placedHours.slice(model.hours.length),
    logged,
    added,
    band: getBand(model, logged, width),
    span: getSpan(model, axis, logged, added, metrics),
  };
}

export type {
  RecapAddedMark,
  RecapLineAxis,
  RecapLineBand,
  RecapLineHour,
  RecapLineLayout,
  RecapLineMetrics,
  RecapLineSpan,
  RecapLoggedMark,
};
export {getLineLayout, getLineMetrics, getLineWidth, getLineX};
