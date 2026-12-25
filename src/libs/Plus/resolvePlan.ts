import asRecord from './asRecord';
import {
  MIN_FEED_GAP,
  PLUS_FEATURES,
  PLUS_NUDGE_LEVELS,
  PLUS_NUDGE_RANGES,
  PLUS_NUDGES,
} from './plan';
import type {
  FeatureRow,
  LimitRow,
  PlusFeature,
  PlusLimitFeature,
  PlusNudgeLevel,
  PlusPace,
  PlusRange,
  PlusSurface,
  PlusTreatment,
} from './plan';

/** A feature as it stands now. */
type ResolvedFeature = Pick<FeatureRow, 'treatment' | 'isBuilt'>;

/** A feature with a number, as it stands now. */
type ResolvedLimit = ResolvedFeature &
  Pick<LimitRow, 'free' | 'plus' | 'base' | 'isServerRecordOnly'>;

/** A surface as it stands now, with the level counted in. */
type ResolvedSurface<S extends PlusSurface> = {is_on: boolean} & Record<
  PlusPace<S>,
  number
>;

/** The plan that comes out of the table and what overrides it. */
type ResolvedPlan = {
  features: Record<Exclude<PlusFeature, PlusLimitFeature>, ResolvedFeature> &
    Record<PlusLimitFeature, ResolvedLimit>;
  nudges: {
    level: PlusNudgeLevel;
    quiet: Record<keyof typeof PLUS_NUDGES.quiet, number>;
    surfaces: {[S in PlusSurface]: ResolvedSurface<S>};
  };
};

/** The last layer that holds something usable wins. */
function pickLast<T>(
  fallback: T,
  values: unknown[],
  isUsable: (value: unknown) => value is T,
): T {
  return values.reduce<T>(
    (last, value) => (isUsable(value) ? value : last),
    fallback,
  );
}

function isIn([min, max]: PlusRange): (value: unknown) => value is number {
  return (value): value is number =>
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max;
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isNudgeLevel(value: unknown): value is PlusNudgeLevel {
  return Object.keys(PLUS_NUDGE_LEVELS).some(level => level === value);
}

/** Every number of a row, each from the last layer that has a usable one. */
function resolveNumbers<K extends string>(
  row: Readonly<Record<K, number>>,
  ranges: Readonly<Record<K, PlusRange>>,
  layers: Array<Record<string, unknown>>,
): Record<K, number> {
  const names = Object.keys(ranges) as K[];
  return Object.fromEntries(
    names.map(name => [
      name,
      pickLast(
        row[name],
        layers.map(layer => layer[name]),
        isIn(ranges[name]),
      ),
    ]),
  ) as Record<K, number>;
}

function resolveFeature(
  row: FeatureRow | LimitRow,
  layers: Array<Record<string, unknown>>,
): ResolvedFeature | ResolvedLimit {
  // Nothing written in an override can switch on what isn't there.
  const overrides = row.isBuilt ? layers : [];
  const feature = {
    isBuilt: row.isBuilt,
    treatment: pickLast(
      row.treatment,
      overrides.map(layer => layer.treatment),
      (value): value is PlusTreatment =>
        row.allowed.some(allowed => allowed === value),
    ),
  };
  if (!('base' in row)) {
    return feature;
  }
  const {free, plus} = resolveNumbers(
    {free: row.free, plus: row.plus},
    {free: row.freeRange, plus: row.plusRange},
    overrides,
  );
  return {
    ...feature,
    free,
    // Nobody gets less for paying.
    plus: Math.max(free, plus),
    base: row.base,
    isServerRecordOnly: row.isServerRecordOnly,
  };
}

/** A surface's row with the overrides, and then the level, counted in. */
function resolveSurface<S extends PlusSurface>(
  surface: S,
  layers: Array<Record<string, unknown>>,
  level: PlusNudgeLevel,
): ResolvedSurface<S> {
  const row: {is_on: boolean} & Record<string, number | boolean> =
    PLUS_NUDGES.surfaces[surface];
  const overrides = layers.map(layer => asRecord(layer[surface]));
  const pace: Partial<Record<string, number>> = resolveNumbers(
    row as Record<string, number>,
    PLUS_NUDGE_RANGES.surfaces[surface] as Record<string, PlusRange>,
    overrides,
  );
  const factor = PLUS_NUDGE_LEVELS[level];
  const scale = (name: string, by: number | undefined, min: number) => {
    const value = pace[name];
    if (value !== undefined && by !== undefined) {
      pace[name] = Math.max(min, Math.ceil(value * by));
    }
  };
  scale('cooldown_days', factor?.cooldown, 1);
  scale('max_per_30_days', factor?.cap, 1);
  scale('every', factor?.feedGap, MIN_FEED_GAP);
  return {
    ...pace,
    is_on:
      !!factor &&
      pickLast(
        row.is_on,
        overrides.map(layer => layer.is_on),
        isBoolean,
      ),
  } as ResolvedSurface<S>;
}

/**
 * The plan as it stands: the table in the build, then the remote override
 * (`config/plus_plan`), then its `variant_b` for somebody with `KIROKU_PLUS_B`.
 * Each value is checked by itself, and one of the wrong kind or out of its
 * range counts as absent, so a typo can't lock anybody out. Takes anything.
 *
 * `labOverride` goes on top of all that, in the same shape: what a tester
 * picked in the Plus lab (`getLabOverride`).
 */
function resolvePlan(
  override: unknown,
  isVariantB: boolean,
  labOverride?: unknown,
): ResolvedPlan {
  const remote = asRecord(override);
  const layers = [
    remote,
    isVariantB ? asRecord(remote.variant_b) : {},
    asRecord(labOverride),
  ];
  const features = layers.map(layer => asRecord(layer.features));
  const nudges = layers.map(layer => asRecord(layer.nudges));
  const surfaces = nudges.map(layer => asRecord(layer.surfaces));
  const level = pickLast(
    PLUS_NUDGES.level as PlusNudgeLevel,
    nudges.map(layer => layer.level),
    isNudgeLevel,
  );
  return {
    features: Object.fromEntries(
      Object.entries(PLUS_FEATURES).map(([name, row]) => [
        name,
        resolveFeature(
          row,
          features.map(layer => asRecord(layer[name])),
        ),
      ]),
    ) as ResolvedPlan['features'],
    nudges: {
      level,
      quiet: resolveNumbers(
        PLUS_NUDGES.quiet,
        PLUS_NUDGE_RANGES.quiet,
        nudges.map(layer => asRecord(layer.quiet)),
      ),
      surfaces: {
        HOME_CARD: resolveSurface('HOME_CARD', surfaces, level),
        FEED_CARD: resolveSurface('FEED_CARD', surfaces, level),
        FULL_SCREEN: resolveSurface('FULL_SCREEN', surfaces, level),
      },
    },
  };
}

export default resolvePlan;
export type {ResolvedFeature, ResolvedLimit, ResolvedPlan, ResolvedSurface};
