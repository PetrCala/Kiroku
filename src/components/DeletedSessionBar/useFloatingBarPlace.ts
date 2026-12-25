import type {ViewStyle} from 'react-native';
import useBottomTabBarInset from '@hooks/useBottomTabBarInset';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTopPlace from '@hooks/useTopPlace';
import variables from '@styles/variables';

/** How far the start button floats above the tabs, or the add button above the
 *  bottom of its screen. */
const START_BUTTON_GAP = 16;
const ADD_BUTTON_GAP = 20;
/** The bar is 44 high and those are 56, so this levels their middles. */
const LEVEL_WITH_BUTTON = (variables.floatingActionButtonSize - 44) / 2;

/**
 * The bottom offset for a bar that floats over the whole app, beside the round
 * button of the screen below it. `undefined` where it has to stay away: nothing
 * may cover what adds a drink, and a session's screens have controls all the
 * way down.
 */
function useFloatingBarPlace(): ViewStyle | undefined {
  const StyleUtils = useStyleUtils();
  const {bottom} = useSafeAreaInsets();
  const tabBarInset = useBottomTabBarInset();
  const place = useTopPlace();

  switch (place) {
    case 'tabs':
      return StyleUtils.getBottom(
        variables.bottomTabHeight +
          tabBarInset +
          START_BUTTON_GAP +
          LEVEL_WITH_BUTTON,
      );
    case 'screen':
      return StyleUtils.getBottom(bottom + ADD_BUTTON_GAP + LEVEL_WITH_BUTTON);
    case 'summary':
    case 'logging':
    case 'none':
    default:
      return undefined;
  }
}

export default useFloatingBarPlace;
