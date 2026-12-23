import {getActionFromState} from '@react-navigation/core';
import type {
  NavigationContainerRef,
  NavigationState,
  PartialState,
} from '@react-navigation/native';
import {StackActions} from '@react-navigation/native';
import getStateFromPath from '@navigation/getStateFromPath';
import isRouteFocused from '@navigation/isRouteFocused';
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
 * Nothing happens when the screen is already the one in front, so a double tap
 * can't stack two copies.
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

  if (isRouteFocused(rootState, stateFromPath)) {
    return;
  }

  if (action.payload.name !== NAVIGATORS.RIGHT_MODAL_NAVIGATOR) {
    action.type = CONST.NAVIGATION.ACTION_TYPE.PUSH;
    navigation.dispatch(action);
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
