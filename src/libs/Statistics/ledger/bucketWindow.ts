import type {DrinkKey} from '@src/types/onyx/Drinks';
import {getDayStep, getEmptyStepTotals, isAlcoholFree} from './dayStep';
import getDaysInWindow from './getDaysInWindow';
import getGrainWindow from './getGrainWindow';
import type {
  Bucket,
  DayRecord,
  DayWindow,
  DrinkTotal,
  Grain,
  Ledger,
  WindowOptions,
} from './types';

type BucketOptions = WindowOptions & {
  /** Count this drink only. The bars keep the colours of the whole days. */
  drinkKey?: DrinkKey;
};

function totalOfDrink(
  day: DayRecord,
  drinkKey: DrinkKey,
): Omit<DrinkTotal, 'key'> {
  let units = 0;
  let drinks = 0;
  day.sessions.forEach(session => {
    const total = session.byDrink.find(({key}) => key === drinkKey);
    units += total?.units ?? 0;
    drinks += total?.drinks ?? 0;
  });
  return {units, drinks};
}

/**
 * The window cut into bars, one for every day, week, month, quarter or year it
 * touches, empty ones included. A bar at either end is cut at the window, so
 * the bars always add up to its summary.
 */
function bucketWindow(
  ledger: Ledger,
  window: DayWindow,
  grain: Grain,
  {limits, weekStart, today, drinkKey}: BucketOptions,
): Bucket[] {
  const {firstDay} = ledger;
  const days = getDaysInWindow(ledger, window);
  const buckets: Bucket[] = [];
  let nextDay = 0;
  let start = window.start;
  while (start <= window.end) {
    const end = Math.min(
      getGrainWindow(start, grain, weekStart).end,
      window.end,
    );
    const isBeforeHistory = firstDay === undefined || end < firstDay;
    const bucket: Bucket = {
      start,
      end,
      units: 0,
      drinks: 0,
      drinkingDays: 0,
      unitsByStep: getEmptyStepTotals(),
      isPartial:
        (start <= today && today <= end) ||
        (!isBeforeHistory && start < firstDay),
      isFuture: start > today,
      isBeforeHistory,
    };
    for (; nextDay < days.length && days[nextDay].day <= end; nextDay += 1) {
      const day = days[nextDay];
      const {units, drinks} = drinkKey ? totalOfDrink(day, drinkKey) : day;
      bucket.units += units;
      bucket.drinks += drinks;
      bucket.unitsByStep[getDayStep(day, limits)] += units;
      if (drinkKey ? drinks > 0 : !isAlcoholFree(day)) {
        bucket.drinkingDays += 1;
      }
    }
    buckets.push(bucket);
    start = end + 1;
  }
  return buckets;
}

/**
 * The average bar, of the finished ones since logging began. `undefined` while
 * there is none.
 */
function averageFinishedBucket(buckets: readonly Bucket[]): number | undefined {
  const finished = buckets.filter(
    bucket => !bucket.isPartial && !bucket.isFuture && !bucket.isBeforeHistory,
  );
  if (finished.length === 0) {
    return undefined;
  }
  return (
    finished.reduce((sum, bucket) => sum + bucket.units, 0) / finished.length
  );
}

export {averageFinishedBucket, bucketWindow};
export type {BucketOptions};
