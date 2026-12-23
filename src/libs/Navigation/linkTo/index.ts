import {getActionFromState} from '@react-navigation/core';
import type {
  NavigationContainerRef,
  NavigationState,
  PartialState,
} from '@react-navigation/native';
import {findFocusedRoute, StackActions} from '@react-navigation/native';
import shallowCompare from '@libs/ObjectUtils';
import extrapolateStateFromParams from '@navigation/extrapolateStateFromParams';
import getStateFromPath from '@navigation/getStateFromPath';
import linkingConfig from '@navigation/linkingConfig';
import type {
  RootStackParamList,
  StackNavigationAction,
} from '@navigation/types';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import type {Route} from '@src/ROUTES';
import getActionForBottomTabNavigator from './getActionForBottomTabNavigator';
import getMinimalAction from './getMinimalAction';

/**
 * Opens the screen a path stands for:
 *  - a tab is switched to, and whatever is open over the tabs closes
 *  - a right modal screen opens over everything, or inside the modal when that
 *    is what the user is looking at
 *  - any other screen is pushed onto the root stack
 *
 * @param type - `UP` puts a right modal screen in place of the current one
 */
export default function linkTo(
  navigation: NavigationContainerRef<RootStackParamList> | null,
  path: Route,
  type?: string,
) {
  if (!navigation) {
    throw new Error(
      "Couldn't find a navigation object. Is your component inside a screen in a navigator?",
    );
  }

  const rootState =
    navigation.getRootState() as NavigationState<RootStackParamList>;
  const stateFromPath = getStateFromPath(`/${path}` as Route) as PartialState<
    NavigationState<RootStackParamList>
  >;
  const action = getActionFromState(
    stateFromPath,
    linkingConfig.config,
  ) as StackNavigationAction;

  // A state too deep for one action. No path in the config makes one.
  if (action?.type !== CONST.NAVIGATION.ACTION_TYPE.NAVIGATE) {
    navigation.reset(stateFromPath);
    return;
  }

  if (action.payload.name === NAVIGATORS.BOTTOM_TAB_NAVIGATOR) {
    const tabAction = getActionForBottomTabNavigator(action, rootState);
    if (!tabAction) {
      return;
    }
    navigation.dispatch(tabAction);
    navigation.dispatch({...StackActions.popToTop(), target: rootState.key});
    return;
  }

  if (action.payload.name !== NAVIGATORS.RIGHT_MODAL_NAVIGATOR) {
    action.type = CONST.NAVIGATION.ACTION_TYPE.PUSH;
    navigation.dispatch(action);
    return;
  }

  // Information about the state may be in the params.
  const currentFocusedRoute = findFocusedRoute(
    extrapolateStateFromParams(rootState),
  );
  const targetFocusedRoute = findFocusedRoute(stateFromPath);

  // If the current focused route is the same as the target focused route, we don't want to navigate.
  if (
    currentFocusedRoute?.name === targetFocusedRoute?.name &&
    shallowCompare(
      currentFocusedRoute?.params as Record<string, string | undefined>,
      targetFocusedRoute?.params as Record<string, string | undefined>,
    )
  ) {
    return;
  }

  const isModalOnTop =
    rootState.routes.at(-1)?.name === NAVIGATORS.RIGHT_MODAL_NAVIGATOR;
  if (type === CONST.NAVIGATION.TYPE.UP) {
    action.type = CONST.NAVIGATION.ACTION_TYPE.REPLACE;
  } else if (!isModalOnTop) {
    action.type = CONST.NAVIGATION.ACTION_TYPE.PUSH;
  }

  navigation.dispatch(getMinimalAction(action, rootState));
}
