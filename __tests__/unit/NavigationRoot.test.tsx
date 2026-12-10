/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule, NavigationContainer) are dictated by the mocked module */

import type * as ReactNavigation from '@react-navigation/native';
import {render} from '@testing-library/react-native';
import React from 'react';
import NavigationRoot from '@libs/Navigation/NavigationRoot';

const mockContainer = jest.fn<void, [{initialState?: unknown}]>();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
  NavigationContainer: (props: {initialState?: unknown}) => {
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
