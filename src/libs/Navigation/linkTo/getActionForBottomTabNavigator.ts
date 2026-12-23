import type {NavigationAction, NavigationState} from '@react-navigation/native';
import type {
  RootStackParamList,
  StackNavigationAction,
} from '@libs/Navigation/types';
import CONST from '@src/CONST';
import type {ActionPayloadParams} from './types';

/**
 * Turns an action aimed at the root stack into one that switches the tab.
 *
 * The bottom tab navigator is backed by a TabRouter, so switching tabs is a
 * NAVIGATE (jump-to), not a stack PUSH, which a TabRouter does not handle.
 *
 * @returns Undefined when the tabs have no state: in the signed-out stack,
 * where the same route holds the initial screen.
 */
function getActionForBottomTabNavigator(
  action: StackNavigationAction,
  state: NavigationState<RootStackParamList>,
): NavigationAction | undefined {
  const bottomTabNavigatorRoute = state.routes.at(0);
  if (
    !bottomTabNavigatorRoute ||
    bottomTabNavigatorRoute.state === undefined ||
    !action ||
    action.type !== CONST.NAVIGATION.ACTION_TYPE.NAVIGATE
  ) {
    return;
  }

  const params = action.payload.params as ActionPayloadParams;

  return {
    type: CONST.NAVIGATION.ACTION_TYPE.NAVIGATE,
    payload: {
      name: params.screen,
      params: params.params as Record<string, string | undefined>,
    },
    target: bottomTabNavigatorRoute.state.key,
  };
}

export default getActionForBottomTabNavigator;
