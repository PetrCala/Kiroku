import {isSameQuestion} from '@libs/MorningRecap';
import type {
  PlacedRecapDrink,
  RecapEnd,
  RecapNow,
  RecapPlan,
} from '@libs/MorningRecap';
import {formatTime} from '@libs/ZonedTime';
import type {DrinkKey, RecapQuestion} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {RecapWalkState} from './recapWalk';
import type {RecapHour, RecapLineGroup, RecapLineModel} from './types';

const HOUR_MS = 60 * 60 * 1000;

/** The type of every drink of a group: an entry can stand for several. */
function getGroupKeys(group: RecapPlan['groups'][number]): DrinkKey[] {
  return group.entries.flatMap(({key, count}) =>
    Array.from({length: count}, () => key),
  );
}

/**
 * The stretch a drink was added to. A night changed on another device may no
 * longer ask about it, and the drink then goes with the nearest one before it.
 */
function getStretch(questions: RecapQuestion[], drink: PlacedRecapDrink) {
  const index = questions.findIndex(question =>
    isSameQuestion(question, drink.question),
  );
  return index < 0
    ? Math.max(0, questions.filter(({from}) => from <= drink.ts).length - 1)
    : index;
}

/** What the line of the evening shows on each step of the walk. */
function getLineModel(
  plan: RecapPlan,
  placed: PlacedRecapDrink[],
  end: RecapEnd,
  walk: RecapWalkState,
  now: RecapNow,
): RecapLineModel {
  const {line, questions, timezone} = plan;
  const toHour = (ts: Timestamp): RecapHour => ({
    ts,
    label: formatTime(ts, timezone).slice(0, 2),
  });
  const hourCount = Math.max(0, Math.floor((now.time - line.to) / HOUR_MS));
  const isSummary = walk.step > questions.length;

  return {
    from: line.from,
    to: line.to,
    hours: line.hours.map(({ts}) => toHour(ts)),
    hoursUntilNow: Array.from({length: hourCount}, (_, index) =>
      toHour(line.to + (index + 1) * HOUR_MS),
    ),
    groups: plan.groups.map((group): RecapLineGroup => ({
      ts: group.from,
      keys: getGroupKeys(group),
    })),
    stretches: questions.map(question => ({
      type: question.type,
      afterGroup: Math.max(
        0,
        plan.groups.findIndex(({to}) => to === question.from),
      ),
      from: question.from,
      to: question.type === 'gap' ? question.to : undefined,
    })),
    added: placed.map(drink => ({
      id: drink.id,
      key: drink.key,
      ts: drink.ts,
      stretch: getStretch(questions, drink),
    })),
    reachedGroup: walk.group,
    reachedStretch: Math.min(walk.step, questions.length),
    hasCurrentGroup: !isSummary,
    askedStretch:
      walk.step > 0 && !isSummary && !walk.playing ? walk.step - 1 : undefined,
    end: walk.step >= questions.length ? end.ts : undefined,
  };
}

/**
 * The added drinks that are listed under a question, in the order of their
 * times. The last one also lists those whose own question is gone, because the
 * night was changed on another device: it's always asked, and every drink has to
 * be somewhere it can be taken back.
 */
function getDrinksUnder(
  questions: RecapQuestion[],
  placed: PlacedRecapDrink[],
  asked: RecapQuestion,
): PlacedRecapDrink[] {
  const last = questions.at(-1);
  const isLast = !!last && isSameQuestion(last, asked);
  return placed.filter(
    ({question}) =>
      isSameQuestion(question, asked) ||
      (isLast && !questions.some(other => isSameQuestion(other, question))),
  );
}

export {getDrinksUnder, getGroupKeys};
export default getLineModel;
