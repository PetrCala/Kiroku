import type {OnyxEntry} from 'react-native-onyx';
import {useOnyx} from 'react-native-onyx';
import {normalizeUsualDrinks} from '@libs/UsualDrinks';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences, UsualDrinks} from '@src/types/onyx';
import useFeatureFlag from './useFeatureFlag';

const usualDrinksSelector = (preferences: OnyxEntry<Preferences>) =>
  normalizeUsualDrinks(preferences?.usual_drinks);

/**
 * What the signed-in user usually drinks, ready to use. `undefined` when they
 * were never asked, and for everybody while `FIRST_RUN_SETUP` is off, so a
 * reader needs no flag check of its own to leave a stored pick alone. A skip
 * is an empty `order`.
 *
 * The object stays the same until the saved pick changes, not whenever some
 * other preference does.
 */
function useUsualDrinks(): UsualDrinks | undefined {
  const isEnabled = useFeatureFlag('FIRST_RUN_SETUP');
  const [usualDrinks] = useOnyx(ONYXKEYS.PREFERENCES, {
    selector: usualDrinksSelector,
    canBeMissing: true,
  });
  return isEnabled ? usualDrinks : undefined;
}

export default useUsualDrinks;
