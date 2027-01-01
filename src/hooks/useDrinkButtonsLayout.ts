import {useOnyx} from 'react-native-onyx';
// From the module that also reads the key ahead of time.
import {setDrinkButtonsLayout} from '@userActions/DrinkButtons';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkButtonsLayout} from '@src/types/onyx';

const {ROWS, TILES} = CONST.SESSION.DRINK_BUTTONS_LAYOUTS;

/**
 * How the drink buttons of one-tap logging are laid out on this device, and the
 * way to change it. Rows until somebody picks tiles.
 */
function useDrinkButtonsLayout(): [
  DrinkButtonsLayout,
  (layout: DrinkButtonsLayout) => void,
] {
  const [layout] = useOnyx(ONYXKEYS.DRINK_BUTTONS_LAYOUT, {
    canBeMissing: true,
  });
  return [layout === TILES ? TILES : ROWS, setDrinkButtonsLayout];
}

export default useDrinkButtonsLayout;
