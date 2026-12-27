import CONST from '@src/CONST';
import type {RecapDrink, RecapQuestion} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {PlacedRecapDrink, RecapEnd, RecapNow, RecapPlan} from './types';

const {MAX_AFTER_LAST_DRINK, ROUND_TO} = CONST.MORNING_RECAP;

const roundDown = (ts: Timestamp) => Math.floor(ts / ROUND_TO) * ROUND_TO;
const roundUp = (ts: Timestamp) => Math.ceil(ts / ROUND_TO) * ROUND_TO;
const roundNearest = (ts: Timestamp) => Math.round(ts / ROUND_TO) * ROUND_TO;

function clamp(ts: Timestamp, min: Timestamp, max: Timestamp): Timestamp {
  return Math.max(min, Math.min(max, ts));
}

/** Whether two questions are about the same stretch of the night. */
function isSameQuestion(a: RecapQuestion, b: RecapQuestion): boolean {
  return a.from === b.from;
}

/** `count` drinks spread evenly between two logged ones, never on either. */
function placeInGap(
  from: Timestamp,
  to: Timestamp,
  count: number,
): Timestamp[] {
  const min = roundUp(from + 1);
  const max = roundDown(to - 1);
  return Array.from({length: count}, (_, index) =>
    clamp(
      roundNearest(from + ((to - from) * (index + 1)) / (count + 1)),
      min,
      max,
    ),
  );
}

/**
 * `count` drinks after `from`, one `pace` apart. More than fit before `until`
 * share the time there is.
 */
function placeAfter(
  from: Timestamp,
  until: Timestamp,
  pace: number,
  count: number,
): Timestamp[] {
  const step = Math.min(pace, (until - from) / count);
  // Right after `from` there may be no whole five minutes left.
  const max = Math.max(from, roundDown(until));
  const min = Math.min(max, roundUp(from));
  return Array.from({length: count}, (_, index) =>
    clamp(roundNearest(from + step * (index + 1)), min, max),
  );
}

/** How far a drink added after the logged one at `from` may land. */
function getLimit(plan: RecapPlan, from: Timestamp, now: RecapNow): Timestamp {
  // A drink logged since the question was asked. What was added before it
  // stays before it.
  const next = plan.groups
    .flatMap(({entries}) => entries)
    .find(({ts}) => ts > from);
  return Math.max(
    from,
    Math.min(from + MAX_AFTER_LAST_DRINK, now.time, next?.ts ?? Infinity),
  );
}

/**
 * Rough times for the drinks added so far, sorted by time
 * (docs/morning-recap.md, 5). They all shift with every tap, so work them out
 * afresh each time and store none of them.
 */
function placeAdded(
  plan: RecapPlan,
  added: RecapDrink[],
  now: RecapNow,
): PlacedRecapDrink[] {
  const byStretch = new Map<Timestamp, RecapDrink[]>();
  added.forEach(drink => {
    const {from} = drink.question;
    byStretch.set(from, [...(byStretch.get(from) ?? []), drink]);
  });
  return [...byStretch.values()]
    .flatMap(drinks => {
      // The night may have changed since: a drink logged on another device, or
      // on Home before the recap was opened again. What was added after the
      // last drink stays right after it. For a gap the plan knows better, and
      // where it no longer asks, the question the drink was added under holds.
      const [{question: asked}] = drinks;
      const question =
        asked.type === 'gap'
          ? (plan.questions.find(other => isSameQuestion(other, asked)) ??
            asked)
          : asked;
      const times =
        question.type === 'gap'
          ? placeInGap(question.from, question.to, drinks.length)
          : placeAfter(
              question.from,
              getLimit(plan, question.from, now),
              plan.pace,
              drinks.length,
            );
      return drinks.map((drink, index) => ({...drink, ts: times[index]}));
    })
    .sort((a, b) => a.ts - b.ts);
}

/**
 * When the session ends: at its last drink, logged or added. Never before it
 * started, which the server would refuse.
 */
function recapEnd(
  plan: RecapPlan,
  placed: ReadonlyArray<Pick<PlacedRecapDrink, 'ts'>>,
): RecapEnd {
  const known = Math.max(plan.startTime, plan.lastDrinkTime);
  const lastPlaced = Math.max(...placed.map(({ts}) => ts));
  return {ts: Math.max(known, lastPlaced), isAbout: lastPlaced > known};
}

export {isSameQuestion, placeAdded, recapEnd};
