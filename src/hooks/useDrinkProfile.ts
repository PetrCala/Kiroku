import {useMemo} from 'react';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import type {DrinkProfile} from '@libs/DrinkRanking/types';

/**
 * The signed-in user's drink profile, built from their recent finished
 * sessions and, with `FIRST_RUN_SETUP` on, their pick of usual drinks
 * (`buildDrinkProfile`). It is what puts drink types in the user's own
 * order rather than a fixed one, so every surface that lists drink types can
 * agree on what comes first.
 *
 * Building it walks the whole session list, so a screen that renders many
 * session tiles reads it ONCE here and passes it down, rather than having each
 * tile build its own.
 */
function useDrinkProfile(): DrinkProfile {
  const drinkingSessions = useCurrentUserDrinkingSessions();
  const isPersonal = useFeatureFlag('FIRST_RUN_SETUP');
  const usualDrinks = useUsualDrinks();

  return useMemo(
    () =>
      buildDrinkProfile(drinkingSessions, {
        personalPrior: isPersonal ? {usualDrinks} : undefined,
      }),
    [drinkingSessions, isPersonal, usualDrinks],
  );
}

export default useDrinkProfile;
