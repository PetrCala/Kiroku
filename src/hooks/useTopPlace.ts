import {useSyncExternalStore} from 'react';
import navigationRef from '@libs/Navigation/navigationRef';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';

/**
 * Where in the app the user is, for whatever comes up over it on its own.
 *
 * - `logging`: where drinks are logged or edited, or on a screen opened from
 *   there, and the morning recap. Nothing may get in the way.
 * - `summary`: a session's summary, or a screen opened from it. It shares its
 *   panel with `logging`, and it's where the user lands after ending a session.
 * - `none`: onboarding, or the navigation isn't up yet.
 */
type TopPlace = 'tabs' | 'screen' | 'summary' | 'logging' | 'none';

type StackRoute = {
  name: string;
  state?: {routes: StackRoute[]};
  params?: Record<string, unknown>;
};

/** The routes inside a navigator's route, the top one last. */
function getInnerRoutes(route: StackRoute | undefined): StackRoute[] {
  if (route?.state) {
    return route.state.routes;
  }
  // Until the navigator has mounted, what it's about to show is in its params.
  const {screen, params} = (route?.params ?? {}) as {
    screen?: string;
    params?: Record<string, unknown>;
  };
  return screen ? [{name: screen, params}] : [];
}

function getSessionPanelPlace(panel: StackRoute): TopPlace {
  const screens = getInnerRoutes(panel).map(({name}) => name);
  // The other screens in the panel (name, note, times, people) belong with the
  // one they were opened from. Anything but the summary counts as logging.
  const isOnSummary =
    screens.lastIndexOf(SCREENS.DRINKING_SESSION.SUMMARY) >
    Math.max(
      screens.lastIndexOf(SCREENS.DRINKING_SESSION.LIVE),
      screens.lastIndexOf(SCREENS.DRINKING_SESSION.EDIT),
    );
  return isOnSummary ? 'summary' : 'logging';
}

function getTopPlace(): TopPlace {
  const state = navigationRef.isReady()
    ? navigationRef.getRootState()
    : undefined;
  const topRoute = state?.routes.at(-1) as StackRoute | undefined;
  switch (topRoute?.name) {
    case undefined:
    case NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR:
      return 'none';
    case NAVIGATORS.BOTTOM_TAB_NAVIGATOR:
      return 'tabs';
    case SCREENS.RECAP:
    case SCREENS.RECAP_PREVIEW:
      return 'logging';
    case NAVIGATORS.RIGHT_MODAL_NAVIGATOR: {
      const panel = getInnerRoutes(topRoute).at(-1);
      return panel?.name === SCREENS.RIGHT_MODAL.DRINKING_SESSION
        ? getSessionPanelPlace(panel)
        : 'screen';
    }
    default:
      return 'screen';
  }
}

function subscribe(onChange: () => void): () => void {
  return navigationRef.addListener('state', onChange);
}

/** Which kind of screen is on top, kept up to date as the user moves around. */
function useTopPlace(): TopPlace {
  return useSyncExternalStore(subscribe, getTopPlace, getTopPlace);
}

export default useTopPlace;
export type {TopPlace};
