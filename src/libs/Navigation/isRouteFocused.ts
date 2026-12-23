import type {NavigationState, PartialState} from '@react-navigation/native';
import {findFocusedRoute} from '@react-navigation/native';
import shallowCompare from '@libs/ObjectUtils';

type FocusedRoute = {name?: string; params?: Record<string, unknown>};

/**
 * The screen a state shows. Right after a navigation the navigator that will
 * show it hasn't mounted yet, and the screen is still in its route's params.
 */
function getFocusedRoute(
  state: NavigationState | PartialState<NavigationState>,
): FocusedRoute {
  let route = findFocusedRoute(state) as FocusedRoute | undefined;
  while (typeof route?.params?.screen === 'string') {
    route = {
      name: route.params.screen,
      params: route.params.params as FocusedRoute['params'],
    };
  }
  return route ?? {};
}

/** Whether the app already shows the screen of another state, with the same params. */
function isRouteFocused(
  currentState: NavigationState,
  targetState: PartialState<NavigationState>,
): boolean {
  const current = getFocusedRoute(currentState);
  const target = getFocusedRoute(targetState);
  return (
    current.name === target.name &&
    // A screen opened without params can have an empty object for them.
    shallowCompare(current.params ?? {}, target.params ?? {})
  );
}

export default isRouteFocused;
