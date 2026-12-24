/**
 * The arithmetic behind the Statistics charts: where a bar stands, how tall it
 * is, which grid lines fit. No React and no colours, so it can be tested as
 * numbers, and one `Path` can carry every bar of a colour.
 */

/** One piece of a bar, bottom to top. `tone` is an index into the chart's tones. */
type BarPart = {
  tone: number;
  value: number;
};

type ChartBar = {
  /** What the bar stands for, unique within the chart. */
  key: string;

  parts: readonly BarPart[];

  /**
   * `counted` is a bar with a value, zero included. `upcoming` is a slot that
   * hasn't happened yet and `untracked` one from before the first logged day:
   * both keep their place and stay empty.
   */
  state: 'counted' | 'upcoming' | 'untracked';

  /**
   * Not all of its days are counted: it's still running, or logging began in
   * the middle of it. Beside whole bars it would otherwise read as less.
   */
  isPartial?: boolean;
};

type PlotFrame = {
  /** Width the bars share, without the gutter of the grid labels. */
  width: number;
  height: number;

  /** The value at the top of the plot. */
  max: number;
};

type BarSlot = {
  /** Left edge and width of the painted bar. */
  x: number;
  width: number;

  /** Middle of the slot, where the bar's label belongs. */
  center: number;
};

type TonePath = {
  tone: number;
  d: string;

  /** The low marks of counted bars with nothing in them. */
  isMark: boolean;

  /** The columns of bars that aren't whole. */
  isPartial: boolean;
};

/** A label stands under the middle of its bar, or starts where the bar does. */
type LabelAnchor = 'center' | 'start';

type AxisLabel = {
  /** Index of the bar the label belongs to. */
  index: number;
  text: string;
};

/** The least room between two bars. */
const MIN_BAR_GAP = 2;
/** The share of a slot that stays empty where there's room for it. */
const BAR_GAP_SHARE = 0.26;
/** A bar is never wider than this, however few there are. */
const MAX_BAR_WIDTH = 26;
const BAR_RADIUS = 4;
/** The line of card surface between two parts of one bar. */
const PART_GAP = 1.5;
/** The least height of a part that has a value, so a small one still shows. */
const MIN_PART_HEIGHT = 1.5;
/** A counted day with nothing in it, as a mark on the baseline. */
const ZERO_BAR_HEIGHT = 2.5;
const ZERO_BAR_RADIUS = 1;

const TICK_STEPS = [1, 2, 5];

function getBarTotal(bar: ChartBar): number {
  return bar.parts.reduce((sum, part) => sum + part.value, 0);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The values to draw grid lines at: one to three round numbers below the
 * tallest bar. The tallest bar itself fills the plot, so nothing above it is
 * wasted on reaching the next round number.
 */
function getTicks(max: number, maxCount = 3): number[] {
  if (!Number.isFinite(max) || max <= 0) {
    return [];
  }
  let magnitude = 10 ** Math.floor(Math.log10(max / (maxCount + 1)));
  // One pass covers every number but the ones that floating point nudges over a
  // power of ten.
  for (let pass = 0; pass < 3; pass++) {
    const scale = magnitude;
    const step = TICK_STEPS.map(size => size * scale).find(
      size => Math.floor(max / size + 1e-9) <= maxCount,
    );
    if (step !== undefined) {
      const count = Math.floor(max / step + 1e-9);
      return Array.from({length: count}, (_, index) =>
        Number(((index + 1) * step).toPrecision(6)),
      );
    }
    magnitude *= 10;
  }
  return [];
}

function getBarSlot(index: number, count: number, plotWidth: number): BarSlot {
  const slot = plotWidth / Math.max(1, count);
  const gap = Math.max(MIN_BAR_GAP, slot * BAR_GAP_SHARE);
  const width = Math.max(1, Math.min(MAX_BAR_WIDTH, slot - gap));
  const center = slot * (index + 0.5);
  return {x: center - width / 2, width, center};
}

/** The bar a point of the plot belongs to: the whole column counts, not the ink. */
function getBarIndexAt(x: number, count: number, plotWidth: number): number {
  if (count === 0 || plotWidth <= 0) {
    return 0;
  }
  const index = Math.floor((x / plotWidth) * count);
  return Math.max(0, Math.min(count - 1, index));
}

/** A rectangle that stands on its bottom edge, rounded at the top only. */
function getColumnPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  const right = x + width;
  const bottom = y + height;
  if (r === 0) {
    return `M${round(x)} ${round(bottom)}V${round(y)}H${round(right)}V${round(bottom)}Z`;
  }
  return (
    `M${round(x)} ${round(bottom)}V${round(y + r)}` +
    `Q${round(x)} ${round(y)} ${round(x + r)} ${round(y)}` +
    `H${round(right - r)}` +
    `Q${round(right)} ${round(y)} ${round(right)} ${round(y + r)}` +
    `V${round(bottom)}Z`
  );
}

type BarPathOptions = {
  /** The tone that marks a counted bar with nothing in it, if the chart has one. */
  zeroTone?: number;

  /**
   * How far the shapes stay inside their outline, so that a 1 wide stroke
   * around them ends at the bar's true edge.
   */
  inset?: number;
};

/**
 * Every bar as one path per tone. A chart of 36 stacked bars is four paths and
 * not a hundred views.
 */
function getBarPaths(
  bars: readonly ChartBar[],
  frame: PlotFrame,
  indexes: readonly number[],
  {zeroTone, inset = 0}: BarPathOptions = {},
): TonePath[] {
  const wholeColumns = new Map<number, string>();
  const partialColumns = new Map<number, string>();
  const marks = new Map<number, string>();
  const scale = frame.max > 0 ? frame.height / frame.max : 0;

  for (const index of indexes) {
    const bar = bars[index];
    if (bar?.state !== 'counted') {
      continue;
    }
    const slot = getBarSlot(index, bars.length, frame.width);
    const parts = bar.parts.filter(part => part.value > 0);

    if (parts.length === 0) {
      if (zeroTone !== undefined) {
        const tone = bar.parts.at(0)?.tone ?? zeroTone;
        const top = frame.height - ZERO_BAR_HEIGHT;
        const mark = getColumnPath(
          slot.x,
          top,
          slot.width,
          ZERO_BAR_HEIGHT,
          ZERO_BAR_RADIUS,
        );
        marks.set(tone, (marks.get(tone) ?? '') + mark);
      }
      continue;
    }

    const columns = bar.isPartial ? partialColumns : wholeColumns;
    const x = slot.x + inset;
    const width = Math.max(0.5, slot.width - inset * 2);
    let bottom = frame.height;
    parts.forEach(({tone, value}, partIndex) => {
      const isTop = partIndex === parts.length - 1;
      const gap = partIndex === 0 ? 0 : PART_GAP;
      const top = Math.max(
        0,
        Math.min(
          bottom - value * scale,
          bottom - gap - MIN_PART_HEIGHT - inset * 2,
        ),
      );
      const height = Math.max(0.5, bottom - gap - top - inset * 2);
      const column = getColumnPath(
        x,
        top + inset,
        width,
        height,
        isTop ? BAR_RADIUS : 0,
      );
      columns.set(tone, (columns.get(tone) ?? '') + column);
      bottom = top;
    });
  }

  const toPaths = (
    byTone: Map<number, string>,
    kind: Pick<TonePath, 'isMark' | 'isPartial'>,
  ) =>
    [...byTone.entries()]
      .sort(([a], [b]) => a - b)
      .map(([tone, d]) => ({tone, d, ...kind}));
  return [
    ...toPaths(marks, {isMark: true, isPartial: false}),
    ...toPaths(wholeColumns, {isMark: false, isPartial: false}),
    ...toPaths(partialColumns, {isMark: false, isPartial: true}),
  ];
}

/**
 * How wide a short label is, near enough to tell whether two of them touch.
 * Digits and capitals of the app's font are about 0.62 of the font size.
 */
function estimateTextWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.62;
}

/**
 * The labels that fit side by side. The later ones win, so the newest year is
 * always named. A regular series is thinned evenly instead: 2019, 2021, 2023.
 */
function getFittingLabels(
  labels: readonly AxisLabel[],
  count: number,
  plotWidth: number,
  fontSize: number,
  anchor: LabelAnchor = 'center',
): AxisLabel[] {
  const slot = plotWidth / Math.max(1, count);
  const gap = fontSize * 0.5;
  const fits = (list: readonly AxisLabel[]) =>
    list.every((label, position) => {
      const next = list[position + 1];
      if (!next) {
        return true;
      }
      const own = estimateTextWidth(label.text, fontSize);
      const needed =
        (anchor === 'start'
          ? own
          : (own + estimateTextWidth(next.text, fontSize)) / 2) + gap;
      return (next.index - label.index) * slot >= needed;
    });

  for (let stride = 1; stride < labels.length; stride++) {
    const offset = (labels.length - 1) % stride;
    const thinned = labels.filter(
      (_, position) => position % stride === offset,
    );
    if (fits(thinned)) {
      return thinned;
    }
    // A short first stretch (a history that starts in November) shouldn't cost
    // every second label after it.
    const withoutFirst = thinned.slice(1);
    if (withoutFirst.length > 0 && fits(withoutFirst)) {
      return withoutFirst;
    }
  }
  return labels.slice(-1);
}

/** Points of a line as a path, one point per step. */
function getLinePath(
  values: readonly number[],
  frame: PlotFrame,
  stepCount: number,
): string {
  const scale = frame.max > 0 ? frame.height / frame.max : 0;
  return values
    .map((value, index) => {
      const x = getStepX(index, stepCount, frame.width);
      const y = frame.height - value * scale;
      return `${index === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`;
    })
    .join('');
}

/** A line's step sits in the middle of the slot a bar of that day would have. */
function getStepX(index: number, stepCount: number, plotWidth: number): number {
  return (plotWidth / Math.max(1, stepCount)) * (index + 0.5);
}

export {
  BAR_RADIUS,
  MIN_BAR_GAP,
  ZERO_BAR_HEIGHT,
  estimateTextWidth,
  getBarIndexAt,
  getBarPaths,
  getBarSlot,
  getBarTotal,
  getFittingLabels,
  getLinePath,
  getStepX,
  getTicks,
};
export type {
  AxisLabel,
  LabelAnchor,
  BarPart,
  BarSlot,
  ChartBar,
  PlotFrame,
  TonePath,
};
