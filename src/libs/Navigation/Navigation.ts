import {
  CommonActions,
  getPathFromState,
  StackActions,
  TabActions,
} from '@react-navigation/native';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import Log from '@libs/Log';
import originalDismissModal from './dismissModal';
import linkingConfig from './linkingConfig';
import linkTo from './linkTo';
import navigationRef from './navigationRef';
import type {NavigationStateRoute, StateOrRoute} from './types';
import getPreviousScreenNameFromState from './getPreviousScreenName';
import getPopModalFlowTarget from './getPopModalFlowTarget';
import getModalFlowBeneathFromState from './getModalFlowBeneath';
import runAfterHistoryUpdate from './runAfterHistoryUpdate';

let resolveNavigationIsReadyPromise: () => void;
const navigationIsReadyPromise = new Promise<void>(resolve => {
  resolveNavigationIsReadyPromise = resolve;
});

let pendingRoute: Route | null = null;

function canNavigate(
  methodName: string,
  params: Record<string, unknown> = {},
): boolean {
  if (navigationRef.isReady()) {
    return true;
  }
  Log.hmmm(
    `[Navigation] ${methodName} failed because navigation ref was not yet ready`,
    params,
  );
  return false;
}

// Re-exporting the dismissModal here to fill in default value for navigationRef. The dismissModal isn't defined in this file to avoid cyclic dependencies.
const dismissModal = (ref = navigationRef) => {
  originalDismissModal(ref);
};

/** Method for finding on which index in stack we are. */
function getActiveRouteIndex(
  stateOrRoute: StateOrRoute,
  index?: number,
): number | undefined {
  if ('routes' in stateOrRoute && stateOrRoute.routes) {
    const childActiveRoute = stateOrRoute.routes[stateOrRoute.index ?? 0];
    return getActiveRouteIndex(childActiveRoute, stateOrRoute.index ?? 0);
  }

  if ('state' in stateOrRoute && stateOrRoute.state?.routes) {
    const childActiveRoute =
      stateOrRoute.state.routes[stateOrRoute.state.index ?? 0];
    return getActiveRouteIndex(childActiveRoute, stateOrRoute.state.index ?? 0);
  }

  if (
    'name' in stateOrRoute &&
    stateOrRoute.name === NAVIGATORS.RIGHT_MODAL_NAVIGATOR
  ) {
    return 0;
  }

  return index;
}

/** Returns the current active route */
function getActiveRoute(): string {
  const currentRoute =
    navigationRef.current && navigationRef.current.getCurrentRoute();
  if (!currentRoute?.name) {
    return '';
  }

  if (currentRoute?.path) {
    return currentRoute.path;
  }

  const routeFromState = getPathFromState(
    navigationRef.getRootState(),
    linkingConfig.config,
  );

  if (routeFromState) {
    return routeFromState;
  }

  return '';
}

/**
 * Main navigation method for redirecting to a route.
 * @param [type] - Type of action to perform. Currently UP is supported.
 */
function navigate(route: Route = ROUTES.HOME, type?: string) {
  if (!canNavigate('navigate', {route})) {
    // Store intended route if the navigator is not yet available,
    // we will try again after the NavigationContainer is ready
    Log.hmmm(
      `[Navigation] Container not yet ready, storing route as pending: ${route}`,
    );
    pendingRoute = route;
    return;
  }
  linkTo(navigationRef.current, route, type);
}

/**
 * Puts `route` in place of the right modal screen in front, and opens `next`
 * over it. Going back from `next` leads to `route`, with the browser's Back
 * button too, and never to the screen that was replaced.
 */
function replaceAndOpen(route: Route, next: Route) {
  navigate(route, CONST.NAVIGATION.TYPE.UP);
  runAfterHistoryUpdate(() => navigate(next));
}

/**
 * Goes one screen back.
 *
 * @param fallbackRoute - Where to go from the first screen of a modal, when no other modal is open below it
 */
function goBack(fallbackRoute?: Route) {
  if (!canNavigate('goBack')) {
    return;
  }

  if (!navigationRef.current?.canGoBack()) {
    Log.hmmm('[Navigation] Unable to go back');
    return;
  }

  // `getRootState`, since `getState` is empty until the first navigation.
  const rootState = navigationRef.getRootState();
  const isFirstRouteInNavigator = !getActiveRouteIndex(rootState);
  if (isFirstRouteInNavigator) {
    const lastRoute = rootState.routes[rootState.routes.length - 1];
    // If the user comes from a different flow (there is more than one route in ModalNavigator) we should go back to the previous flow on UP button press instead of using the fallbackRoute.
    if (
      lastRoute?.name === NAVIGATORS.RIGHT_MODAL_NAVIGATOR &&
      (lastRoute.state?.index ?? 0) > 0
    ) {
      navigationRef.current.goBack();
      return;
    }
  }

  if (isFirstRouteInNavigator && fallbackRoute) {
    navigate(fallbackRoute, CONST.NAVIGATION.TYPE.UP);
    return;
  }

  navigationRef.current.goBack();
}

/**
 * Pop the topmost modal flow off, landing on whatever is beneath it (e.g. the
 * Day Overview), or the tabs if nothing is beneath. The target-selection
 * logic — and why a single-flow modal must be popped off the ROOT rather than
 * its own inner stack — lives in {@link getPopModalFlowTarget}.
 */
function popModalFlow() {
  const target = getPopModalFlowTarget(navigationRef.getRootState());
  if (!target || !canNavigate('popModalFlow')) {
    return;
  }
  navigationRef.current?.dispatch({
    ...StackActions.pop(),
    target,
  });
}

/**
 * Returns the name of the screen directly below the focused one in the
 * innermost active stack. See {@link getPreviousScreenNameFromState}.
 */
function getPreviousScreenName(): string | undefined {
  return getPreviousScreenNameFromState(navigationRef.getRootState());
}

/**
 * Returns the name of the flow {@link popModalFlow} would land on inside the
 * open modal. See {@link getModalFlowBeneathFromState}.
 */
function getModalFlowBeneath(): string | undefined {
  return getModalFlowBeneathFromState(navigationRef.getRootState());
}

/** Close everything over the tabs, and stay on the tab the user is on. */
function popToTabs() {
  const rootState = navigationRef.getRootState();
  navigationRef.dispatch({...StackActions.popToTop(), target: rootState.key});
}

/** Close everything over the tabs and select Home. */
function resetToHome() {
  const rootState = navigationRef.getRootState();
  const bottomTabKey = rootState.routes.find(
    (item: NavigationStateRoute) =>
      item.name === NAVIGATORS.BOTTOM_TAB_NAVIGATOR,
  )?.state?.key;
  if (bottomTabKey) {
    navigationRef.dispatch({
      ...TabActions.jumpTo(SCREENS.HOME),
      target: bottomTabKey,
    });
  }
  navigationRef.dispatch({...StackActions.popToTop(), target: rootState.key});
}

/**
 * Drop what the tabs remember, the selected one included, so that they open on
 * Home the next time they mount. For signing out: the signed-out screens reuse
 * the tabs' route and would hand its state to the next sign-in.
 */
function forgetTabs() {
  // No navigator is up after a render crash, and so there's nothing to drop.
  if (!navigationRef.isReady()) {
    return;
  }
  const rootState = navigationRef.getRootState();
  navigationRef.resetRoot({
    ...rootState,
    routes: rootState.routes.map(route =>
      route.name === NAVIGATORS.BOTTOM_TAB_NAVIGATOR
        ? {...route, state: undefined}
        : route,
    ),
  });
}

/**
 * Update route params for the specified route.
 */
function setParams(params: Record<string, unknown>, routeKey = '') {
  navigationRef.current?.dispatch({
    ...CommonActions.setParams(params),
    source: routeKey,
  });
}

/**
 * Navigate to the route that we originally intended to go to
 * but the NavigationContainer was not ready when navigate() was called
 */
function goToPendingRoute() {
  if (pendingRoute === null) {
    return;
  }
  Log.hmmm(
    `[Navigation] Container now ready, going to pending route: ${pendingRoute}`,
  );
  navigate(pendingRoute);
  pendingRoute = null;
}

function isNavigationReady(): Promise<void> {
  return navigationIsReadyPromise;
}

function setIsNavigationReady() {
  goToPendingRoute();
  resolveNavigationIsReadyPromise();
}

/**
 * Waits until it is safe to navigate to a route that lives over the auth wall.
 *
 * Upstream this waited for a protected screen (`PROTECTED_SCREENS.CONCIERGE`) to show up in the
 * navigation state, via an immediate check plus a 'state' listener. That screen does not exist in
 * this fork, so the check was stubbed out to always return false, which left the promise with no
 * way to ever settle: every caller awaiting it hung forever.
 *
 * Until a real protected-screen check exists here, navigator readiness is the only readiness signal
 * this fork actually has, so we resolve on that. Do not "restore" the protected-route wait without
 * also restoring a check that can return true.
 *
 * @returns A promise that resolves once the navigator is ready.
 *
 * @example
 * waitForProtectedRoutes()
 *     .then(()=> console.log('Safe to navigate!'))
 */
function waitForProtectedRoutes(): Promise<void> {
  return isNavigationReady();
}

export default {
  dismissModal,
  forgetTabs,
  getActiveRoute,
  getModalFlowBeneath,
  getPreviousScreenName,
  goBack,
  isNavigationReady,
  navigate,
  popModalFlow,
  popToTabs,
  replaceAndOpen,
  resetToHome,
  setIsNavigationReady,
  setParams,
  waitForProtectedRoutes,
};

export {navigationRef};
