import type {NavigationState} from '@react-navigation/native';
import {
  DefaultTheme,
  getPathFromState,
  NavigationContainer,
} from '@react-navigation/native';
import React, {useMemo} from 'react';
import useTheme from '@hooks/useTheme';
import Log from '@libs/Log';
import * as ProductEvents from '@libs/ProductEvents';
import AppNavigator from './AppNavigator';
import {setFrontRoute} from './frontRoute';
import getLoggablePath from './getLoggablePath';
import linkingConfig from './linkingConfig';
import Navigation, {navigationRef} from './Navigation';

type NavigationRootProps = {
  /** Whether the current user is logged in with an authToken */
  authenticated: boolean;

  /** Fired when react-navigation is ready */
  onReady: () => void;
};

/**
 * Intercept navigation state changes and log it
 */
function parseAndLogRoute(state: NavigationState) {
  if (!state) {
    return;
  }

  const currentPath = getPathFromState(state, linkingConfig.config);
  Log.info('Navigating to route', false, {
    path: getLoggablePath(currentPath),
  });

  Navigation.setIsNavigationReady();
}

function NavigationRoot({authenticated, onReady}: NavigationRootProps) {
  const theme = useTheme();

  // https://reactnavigation.org/docs/themes
  const navigationTheme = useMemo(
    () => ({
      ...DefaultTheme,
      colors: {
        ...DefaultTheme.colors,
        background: theme.appBG,
      },
    }),
    [theme],
  );

  const handleStateChange = (state: NavigationState | undefined) => {
    if (!state) {
      return;
    }
    const currentRoute = navigationRef.getCurrentRoute();
    if (__DEV__) {
      // Dev-only: route params can include userID/sessionId, so we must not log
      // them to the device console in production builds.
      console.debug(
        `[NAVIGATION] screen: ${currentRoute?.name}, params: ${JSON.stringify(currentRoute?.params ?? {})}`,
      );
    }

    parseAndLogRoute(state);
    setFrontRoute(currentRoute);
    ProductEvents.handleNavigation(state);
  };

  const handleReady = () => {
    onReady();
    setFrontRoute(navigationRef.getCurrentRoute());
    // The state the app starts in isn't a change of state.
    ProductEvents.handleNavigation(navigationRef.getRootState());
  };

  return (
    // No `initialState`: a page load opens what its URL says, and `/` is Home.
    // A native cold start has no URL, so it opens Home too.
    <NavigationContainer
      onStateChange={handleStateChange}
      onReady={handleReady}
      theme={navigationTheme}
      ref={navigationRef}
      linking={linkingConfig}
      documentTitle={{
        enabled: false,
      }}>
      <AppNavigator authenticated={authenticated} />
    </NavigationContainer>
  );
}

NavigationRoot.displayName = 'NavigationRoot';

export default NavigationRoot;
