import {checkRecapDrink} from '@libs/MorningRecap';
import type {RecapNight} from '@libs/MorningRecap';
import type {DrinksToUnits, RecapDraft, RecapDrink} from '@src/types/onyx';

type RecapMisfits = {
  /** The added drinks that can't be in the session, in the order they were added */
  drinks: RecapDrink[];

  /** Some of them would take it over the most units a session holds */
  hasTooMany: boolean;

  /** Some are of a type that has been set to 0 units since they were added */
  hasNoUnits: boolean;
};

/**
 * Which added drinks keep the recap from being saved. A chip lets nothing in
 * that doesn't fit, but the night can fill up on another device, and a type's
 * units can change, while the recap is open or waits half done.
 *
 * `finishRecap` refuses all of them for the first one that doesn't fit, by the
 * same check and in the same order. Without the ones found here the rest fits.
 */
function getMisfits(
  night: RecapNight,
  draft: RecapDraft,
  drinksToUnits: DrinksToUnits | undefined,
): RecapMisfits {
  const misfits: RecapMisfits = {
    drinks: [],
    hasTooMany: false,
    hasNoUnits: false,
  };
  if (!drinksToUnits) {
    return misfits;
  }
  // An earlier try may have got some into the session already. They count as
  // added, and stay.
  const isIn = ({id}: RecapDrink) => !!night.entries?.[id];
  const fitting = {
    added: draft.added.filter(isIn),
    takenBack: draft.takenBack,
  };
  draft.added
    .filter(drink => !isIn(drink))
    .forEach(drink => {
      const check = checkRecapDrink(night, fitting, drink.key, drinksToUnits);
      if (check === 'ok') {
        fitting.added.push(drink);
        return;
      }
      misfits.drinks.push(drink);
      misfits.hasTooMany ||= check === 'full';
      misfits.hasNoUnits ||= check === 'no-units';
    });
  return misfits;
}

export default getMisfits;
export type {RecapMisfits};
