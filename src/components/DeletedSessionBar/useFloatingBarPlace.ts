import {useSyncExternalStore} from 'react';
import type {ViewStyle} from 'react-native';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import navigationRef from '@libs/Navigation/navigationRef';
import variables from '@styles/variables';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';

type Place = 'overTabs' | 'overScreen' | 'none';

/** How far the start button floats above the tabs, or the add button above the
 *  bottom of its screen. */
const START_BUTTON_GAP = 16;
const ADD_BUTTON_GAP = 20;
/** The bar is 44 high and those are 56, so this levels their middles. */
const LEVEL_WITH_BUTTON = (variables.floatingActionButtonSize - 44) / 2;

/**
 * Where there's room for the bar on the screen that's on top.
 *
 * Nowhere on the screens a session is logged on: nothing may cover what adds a
 * drink, and they have controls all the way down.
 */
function getPlace(): Place {
  const state = navigationRef.isReady()
    ? navigationRef.getRootState()
    : undefined;
  const topRoute = state?.routes.at(-1);
  switch (topRoute?.name) {
    case undefined:
    case NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR:
      return 'none';
    case NAVIGATORS.BOTTOM_TAB_NAVIGATOR:
      return 'overTabs';
    case NAVIGATORS.RIGHT_MODAL_NAVIGATOR: {
      // Until the panel has mounted, what it's about to show is in its params.
      const panel =
        topRoute?.state?.routes.at(-1)?.name ??
        (topRoute?.params as {screen?: string} | undefined)?.screen;
      return panel === SCREENS.RIGHT_MODAL.DRINKING_SESSION
        ? 'none'
        : 'overScreen';
    }
    default:
      return 'overScreen';
  }
}

function subscribe(onChange: () => void): () => void {
  return navigationRef.addListener('state', onChange);
}

/**
 * The bottom offset for a bar that floats over the whole app, beside the round
 * button of the screen below it. `undefined` where it has to stay away.
 */
function useFloatingBarPlace(): ViewStyle | undefined {
  const StyleUtils = useStyleUtils();
  const {bottom} = useSafeAreaInsets();
  const place = useSyncExternalStore(subscribe, getPlace, getPlace);

  switch (place) {
    case 'overTabs':
      return StyleUtils.getBottom(
        variables.bottomTabHeight + START_BUTTON_GAP + LEVEL_WITH_BUTTON,
      );
    case 'overScreen':
      return StyleUtils.getBottom(bottom + ADD_BUTTON_GAP + LEVEL_WITH_BUTTON);
    case 'none':
    default:
      return undefined;
  }
}

export default useFloatingBarPlace;
