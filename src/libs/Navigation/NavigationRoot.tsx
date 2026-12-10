import type {NavigationState} from '@react-navigation/native';
import {DefaultTheme, NavigationContainer} from '@react-navigation/native';
import React, {useContext, useEffect, useMemo, useRef} from 'react';
import useTheme from '@hooks/useTheme';
import Log from '@libs/Log';
import {ScrollOffsetContext} from '@components/ScrollOffsetContextProvider';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import AppNavigator from './AppNavigator';
import linkingConfig from './linkingConfig';
import customGetPathFromState from './linkingConfig/customGetPathFromState';
import Navigation, {navigationRef} from './Navigation';
import setupCustomAndroidBackHandler from './setupCustomAndroidBackHandler';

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

  const currentPath = customGetPathFromState(state, linkingConfig.config);

  // Don't log the route transitions from OldDot because they contain authTokens
  if (currentPath.includes('/transition')) {
    Log.info(
      'Navigating from transition link from OldDot using short lived authToken',
    );
  } else {
    Log.info('Navigating to route', false, {path: currentPath});
  }

  Navigation.setIsNavigationReady();
}

function NavigationRoot({authenticated, onReady}: NavigationRootProps) {
  const firstRenderRef = useRef(true);
  const theme = useTheme();
  const {cleanStaleScrollOffsets} = useContext(ScrollOffsetContext);
  const {shouldUseNarrowLayout} = useResponsiveLayout();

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

  useEffect(() => {
    if (firstRenderRef.current) {
      setupCustomAndroidBackHandler();

      // we don't want to make the report back button go back to LHN if the user
      // started on the small screen so we don't set it on the first render
      // making it only work on consecutive changes of the screen size
      firstRenderRef.current = false;
      return;
    }
    Navigation.setShouldPopAllStateOnUP(!shouldUseNarrowLayout);
  }, [shouldUseNarrowLayout]);

  const handleStateChange = (state: NavigationState | undefined) => {
    if (!state) {
      return;
    }
    const currentRoute = navigationRef.getCurrentRoute();
    if (__DEV__) {
      // Dev-only: route params can include userID/sessionId, so we must not log
      // them to the device console in production builds.
      // TODO change this to Firebase.log
      console.debug(
        `[NAVIGATION] screen: ${currentRoute?.name}, params: ${JSON.stringify(currentRoute?.params ?? {})}`,
      );
    }

    // const activeWorkspaceID = getPolicyIDFromState(state as NavigationState<RootStackParamList>);
    // // Performance optimization to avoid context consumers to delay first render
    // setTimeout(() => {
    //     currentReportIDValue?.updateCurrentReportID(state);
    //     setActiveWorkspaceID(activeWorkspaceID);
    // }, 0);

    parseAndLogRoute(state);

    // We want to clean saved scroll offsets for screens that aren't anymore in the state.
    cleanStaleScrollOffsets(state);
  };

  return (
    // No `initialState`: a page load opens what its URL says, and `/` is Home.
    // A native cold start has no URL, so it opens Home too.
    <NavigationContainer
      onStateChange={handleStateChange}
      onReady={onReady}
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
