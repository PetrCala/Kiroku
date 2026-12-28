/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule, NavigationContainer) are dictated by the mocked module */

import type * as ReactNavigation from '@react-navigation/native';
import {render} from '@testing-library/react-native';
import React from 'react';
import Log from '@libs/Log';
import {
  getFrontRouteKey,
  getFrontScreen,
  subscribeToFrontRoute,
} from '@libs/Navigation/frontRoute';
import type {FrontRoute} from '@libs/Navigation/frontRoute';
import navigationRef from '@libs/Navigation/navigationRef';
import NavigationRoot from '@libs/Navigation/NavigationRoot';
import getLoggablePath from '@libs/Navigation/getLoggablePath';
import SCREENS from '@src/SCREENS';

type ContainerProps = {
  initialState?: unknown;
  onStateChange?: (state: unknown) => void;
};
const mockContainer = jest.fn<void, [ContainerProps]>();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
  NavigationContainer: (props: ContainerProps) => {
    mockContainer(props);
    return null;
  },
}));

jest.mock('@libs/Navigation/AppNavigator', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'user'}}}),
}));

// Reached through the actions NavigationRoot imports, and not loadable in Jest.
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {},
}));

/**
 * A web load of `/` has to open the same screen every time. The app used to
 * rebuild the navigation state from the stored last visited path, but only when
 * Onyx had hydrated that path before the first signed-in render, so a reload
 * sometimes reopened that screen and sometimes showed Home. The URL alone
 * decides now, so the container gets no initial state, whatever was loaded.
 */
describe('NavigationRoot initial state', () => {
  beforeEach(() => {
    mockContainer.mockClear();
  });

  test.each([
    ['nothing stored has loaded', {}],
    [
      'a stored path has loaded',
      {lastVisitedPath: '/settings', initialUrl: 'http://localhost:8082/'},
    ],
    [
      'a stored path loads before the page URL is known',
      {lastVisitedPath: '/settings', initialUrl: null},
    ],
  ])('leaves the screen to the URL when %s', (_, stored) => {
    render(
      <NavigationRoot
        // The props the old restore read, passed so that bringing it back fails
        // here.
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...stored}
        authenticated
        onReady={jest.fn()}
      />,
    );

    expect(mockContainer).toHaveBeenCalled();
    expect(mockContainer.mock.lastCall?.[0].initialState).toBeUndefined();
  });
});

describe('the log of routes', () => {
  it('does not say which friend is nearby', () => {
    const info = jest.spyOn(Log, 'info').mockImplementation(() => undefined);
    render(<NavigationRoot authenticated onReady={jest.fn()} />);
    mockContainer.mock.lastCall?.[0].onStateChange?.({
      index: 0,
      routes: [{name: SCREENS.NEARBY_MATCH, params: {friendID: 'kuba-id'}}],
    });
    expect(info).toHaveBeenCalledWith('Navigating to route', false, {
      path: '/nearby/:friendID',
    });
    expect(JSON.stringify(info.mock.calls)).not.toContain('kuba-id');
    info.mockRestore();
  });

  test.each([
    ['nearby/kuba-id?from=home', 'nearby/:friendID?from=home'],
    ['/settings/privacy/nearby-friends', '/settings/privacy/nearby-friends'],
    ['/profile/kuba-id', '/profile/kuba-id'],
    ['/', '/'],
  ])('writes %s as %s', (path, expected) => {
    expect(getLoggablePath(path)).toBe(expected);
  });
});

// For what waits for somebody to come back from one screen (`frontRoute`).
it('says which screen is in front, also before its navigator has mounted', () => {
  const getCurrentRoute = jest.spyOn(navigationRef, 'getCurrentRoute');
  const listener = jest.fn();
  const stop = subscribeToFrontRoute(listener);
  render(<NavigationRoot authenticated onReady={jest.fn()} />);
  const moveTo = (route: FrontRoute) => {
    getCurrentRoute.mockReturnValue(
      route as ReturnType<typeof navigationRef.getCurrentRoute>,
    );
    mockContainer.mock.lastCall?.[0].onStateChange?.({
      key: 'root',
      index: 0,
      routeNames: [route.name],
      routes: [route],
      type: 'stack',
      stale: false,
    });
  };

  moveTo({key: 'home-1', name: SCREENS.HOME});
  expect([getFrontRouteKey(), getFrontScreen()]).toEqual([
    'home-1',
    SCREENS.HOME,
  ]);
  moveTo({
    key: 'panel-1',
    name: 'RightModalNavigator',
    params: {screen: 'Settings', params: {screen: SCREENS.SETTINGS.PLUS}},
  });
  expect([getFrontRouteKey(), getFrontScreen()]).toEqual([
    'panel-1',
    SCREENS.SETTINGS.PLUS,
  ]);
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  getCurrentRoute.mockRestore();
});
