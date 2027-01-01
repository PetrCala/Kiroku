import type {Route} from '@react-navigation/native';
import NAVIGATORS from '@src/NAVIGATORS';

/** In front for a moment, until the navigator has mounted its first screen. */
const NAVIGATOR_NAMES: string[] = Object.values(NAVIGATORS);

/** A route as React Navigation has it, as far as it's needed here. */
type FrontRoute = Pick<Route<string>, 'key' | 'name' | 'params'>;

type ScreenParams = {
  screen?: string;
  params?: ScreenParams;
  sessionId?: unknown;
};

let frontRoute: FrontRoute | undefined;
const listeners = new Set<() => void>();

/** `NavigationRoot` says which route is in front, whenever that changes. */
function setFrontRoute(route: FrontRoute | undefined): void {
  if (route === frontRoute) {
    return;
  }
  frontRoute = route;
  listeners.forEach(listener => listener());
}

/** The route in front. It tells two of the same screen apart. */
function getFrontRouteKey(): string | undefined {
  return frontRoute?.key;
}

/** The screen in front, and what it was opened with. */
function getFront(): {name?: string; params?: ScreenParams} {
  // Until a navigator has mounted, the screen it's about to show is in its
  // params.
  let name = frontRoute?.name;
  let params = frontRoute?.params as ScreenParams | undefined;
  while (params?.screen) {
    name = params.screen;
    params = params.params;
  }
  return {name, params};
}

/** The screen in front. `undefined` until the navigation is up. */
function getFrontScreen(): string | undefined {
  return getFront().name;
}

/** The same, but `undefined` too while its navigator is still mounting. */
function getMountedFrontScreen(): string | undefined {
  const name = getFrontScreen();
  return name && NAVIGATOR_NAMES.includes(name) ? undefined : name;
}

/** The session the screen in front was opened for, when there is one. */
function getFrontSessionId(): string | undefined {
  const sessionId = getFront().params?.sessionId;
  return typeof sessionId === 'string' ? sessionId : undefined;
}

/** Hear of every change of the route in front. */
function subscribeToFrontRoute(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Where the user is, for something that waits for them to come back. It runs
 * nothing of React Navigation, so whoever asks doesn't bring all of that in.
 */
export {
  getFrontRouteKey,
  getFrontScreen,
  getFrontSessionId,
  getMountedFrontScreen,
  setFrontRoute,
  subscribeToFrontRoute,
};
export type {FrontRoute};
