import {sumEntryUnits} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {
  DrinkingSessionId,
  DrinkKey,
  DrinksToUnits,
  RecapDraft,
  RecapDrink,
} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import {getLoggedEntries} from './plan';
import type {RecapDrinkCheck, RecapNight, RecapPlan} from './types';

/**
 * The changes a draft goes through, on their own. The recap itself makes them
 * through `actions/MorningRecap`, which stores the draft. A preview, which
 * saves nothing, keeps one in its own state and changes it with these.
 */

/** A recap that has just opened. */
function createDraft(sessionId: DrinkingSessionId): RecapDraft {
  return {sessionId, added: [], takenBack: [], step: 0};
}

/** One tap on a chip. */
function withDrink(draft: RecapDraft, drink: RecapDrink): RecapDraft {
  return {...draft, added: [...draft.added, drink]};
}

/** A drink taken back. */
function withoutDrink(draft: RecapDraft, id: SessionEntryId): RecapDraft {
  if (!draft.added.some(drink => drink.id === id)) {
    return draft;
  }
  return {
    ...draft,
    added: draft.added.filter(drink => drink.id !== id),
    takenBack: [...draft.takenBack, id],
  };
}

/** The user went on, or back. */
function withStep(draft: RecapDraft, step: number): RecapDraft {
  return {...draft, step};
}

/** The step the summary is on, after one for each question. */
function getSummaryStep(plan: RecapPlan): number {
  return plan.questions.length + 1;
}

/**
 * The step to show. The night may have fewer questions than when the draft was
 * left, and there is nothing after the summary.
 */
function getDraftStep(plan: RecapPlan, draft: RecapDraft): number {
  return Math.min(draft.step, getSummaryStep(plan));
}

/**
 * Whether one more drink of a type fits on top of everything logged and added.
 * The app would drop one that doesn't without a word.
 */
function checkRecapDrink(
  night: RecapNight,
  draft: Pick<RecapDraft, 'added' | 'takenBack'>,
  key: DrinkKey,
  drinksToUnits: DrinksToUnits | undefined,
): RecapDrinkCheck {
  const units = drinksToUnits?.[key] ?? 0;
  if (units <= 0) {
    return 'no-units';
  }
  const taken =
    sumEntryUnits(getLoggedEntries(night, draft), drinksToUnits) +
    sumEntryUnits(
      draft.added.map(drink => ({key: drink.key, count: 1})),
      drinksToUnits,
    );
  return units > CONST.MAX_ALLOWED_UNITS - taken ? 'full' : 'ok';
}

export {
  checkRecapDrink,
  createDraft,
  getDraftStep,
  getSummaryStep,
  withDrink,
  withoutDrink,
  withStep,
};
