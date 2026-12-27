import {useState} from 'react';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useServingHistory from '@hooks/useServingHistory';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {rankQuickAdd} from '@libs/DrinkRanking';
import type {RecapNight} from '@libs/MorningRecap';
import {getQuickAddServing, getServingOverrides} from '@libs/SessionCapture';
import type {DrinkKey, DrinksToUnits, RecapDrink} from '@src/types/onyx';

type RecapDrinks = {
  /** The chips: the live card's order, without the types counted as 0 units */
  drinkKeys: DrinkKey[];

  drinksToUnits: DrinksToUnits | undefined;

  /**
   * A drink as a tap on its chip adds it: in the size and strength last used,
   * or else the user's usual ones
   */
  getDrink: (
    drinkKey: DrinkKey,
  ) => Pick<RecapDrink, 'key' | 'volume_ml' | 'abv'>;
};

/**
 * What the user can add in a recap of this night. Use it once the preferences
 * have loaded: the order is worked out when the recap opens and stays, so that
 * no chip moves under a finger.
 */
function useRecapDrinks(night: RecapNight): RecapDrinks {
  const drinksToUnits = useCurrentUserPreferences()?.drinks_to_units;
  const profile = useDrinkProfile();
  const {latestElsewhere} = useServingHistory(night);
  const usualDrinks = useUsualDrinks();
  const [drinkKeys] = useState(() =>
    rankQuickAdd(profile, night).filter(key => (drinksToUnits?.[key] ?? 0) > 0),
  );

  return {
    drinkKeys,
    drinksToUnits,
    getDrink: key => ({
      key,
      ...getServingOverrides(
        key,
        getQuickAddServing(night, key, latestElsewhere[key], usualDrinks),
      ),
    }),
  };
}

export default useRecapDrinks;
