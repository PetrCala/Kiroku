import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {PlacedRecapDrink, RecapEnd, RecapPlan} from '@libs/MorningRecap';
import {formatTime} from '@libs/ZonedTime';
import type {RecapDrinkCount} from '@src/languages/params';
import type {DrinkKey, RecapQuestion} from '@src/types/onyx';
import {getGroupKeys} from './recapLineModel';
import type {RecapWalkState} from './recapWalk';
import type {RecapLineModel} from './types';

type Translate = LocaleContextProps['translate'];

/** Each drink type once, in the order it first came, with how many there were. */
function countByType(keys: DrinkKey[]): RecapDrinkCount[] {
  return [...new Set(keys)].map(key => ({
    key,
    count: keys.filter(other => other === key).length,
  }));
}

/** The end as the texts take it. */
function getEndParams(plan: RecapPlan, end: RecapEnd) {
  return {time: formatTime(end.ts, plan.timezone), isAbout: end.isAbout};
}

/** What stands under the clock on the first screen and while the night plays. */
function getCueTexts(
  plan: RecapPlan,
  walk: RecapWalkState,
  addedCount: number,
  translate: Translate,
): {label: string; line: string} {
  const group = plan.groups[walk.group];
  const drinks = countByType(getGroupKeys(group));
  const {drinkCount} = plan;
  const list = translate('morningRecap.cue.drinks', {drinks});

  if (walk.playing) {
    const before = plan.groups
      .slice(0, walk.group)
      .reduce((sum, other) => sum + other.drinkCount, 0);
    return {
      label: list,
      line: translate('morningRecap.cue.position', {
        from: before + 1,
        to: before + group.drinkCount,
        drinkCount,
      }),
    };
  }

  const logged = translate('morningRecap.cue.logged', {drinkCount, addedCount});
  if (plan.groups.length > 1) {
    return {
      label:
        group.drinkCount === 1
          ? translate('morningRecap.cue.first', {drinkKey: drinks[0].key})
          : list,
      line: logged,
    };
  }
  if (group.drinkCount === 1) {
    return {
      label: translate('morningRecap.cue.single', {drinkKey: drinks[0].key}),
      line: addedCount > 0 ? logged : translate('morningRecap.cue.onlyDrink'),
    };
  }
  return {
    label: list,
    line: addedCount > 0 ? logged : translate('morningRecap.cue.allLogged'),
  };
}

function getQuestionTitle(
  plan: RecapPlan,
  question: RecapQuestion,
  translate: Translate,
): string {
  const from = formatTime(question.from, plan.timezone);
  if (question.type === 'gap') {
    return translate('morningRecap.question.gap', {
      from,
      to: formatTime(question.to, plan.timezone),
    });
  }
  return translate(
    plan.groups.length === 1
      ? 'morningRecap.question.afterOnly'
      : 'morningRecap.question.after',
    {time: from},
  );
}

/** One line for every stretch something was added in: what, and about when. */
function getAddedLines(
  plan: RecapPlan,
  placed: PlacedRecapDrink[],
  translate: Translate,
): string[] {
  const stretches = [...new Set(placed.map(({question}) => question.from))];
  return stretches.map(from => {
    const drinks = placed.filter(({question}) => question.from === from);
    return translate('morningRecap.summary.added', {
      drinks: countByType(drinks.map(({key}) => key)),
      times: drinks.map(({ts}) => formatTime(ts, plan.timezone)),
    });
  });
}

/** The line of the evening in words. Drinks the night hasn't got to aren't named. */
function getLineLabel(
  plan: RecapPlan,
  model: RecapLineModel,
  end: RecapEnd,
  translate: Translate,
): string {
  const logged = model.groups.map(({ts, keys}, index) => {
    const time = formatTime(ts, plan.timezone);
    return {
      ts,
      text:
        index > model.reachedGroup
          ? translate('morningRecap.line.later', {
              time,
              drinkCount: keys.length,
            })
          : translate('morningRecap.line.logged', {
              time,
              drinks: countByType(keys),
            }),
    };
  });
  const added = model.added.map(({ts, key}) => ({
    ts,
    text: translate('morningRecap.line.added', {
      time: formatTime(ts, plan.timezone),
      drinkKey: key,
    }),
  }));
  return translate('morningRecap.line.label', {
    marks: [...logged, ...added]
      .sort((a, b) => a.ts - b.ts)
      .map(({text}) => text),
    end: model.end === undefined ? undefined : getEndParams(plan, end),
  });
}

export {
  countByType,
  getAddedLines,
  getCueTexts,
  getEndParams,
  getLineLabel,
  getQuestionTitle,
};
