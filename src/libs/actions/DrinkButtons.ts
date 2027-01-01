import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkButtonsLayout} from '@src/types/onyx';

// Read once so that the session screen finds the layout at hand when it opens,
// and doesn't draw the other one first.
Onyx.connectWithoutView({
  key: ONYXKEYS.DRINK_BUTTONS_LAYOUT,
  callback: () => {},
});

/**
 * Lay the drink buttons of one-tap logging out as rows or as tiles, on this
 * device only (docs/one-tap-logging.md).
 */
function setDrinkButtonsLayout(layout: DrinkButtonsLayout): void {
  Onyx.set(ONYXKEYS.DRINK_BUTTONS_LAYOUT, layout);
}

// eslint-disable-next-line import/prefer-default-export
export {setDrinkButtonsLayout};
