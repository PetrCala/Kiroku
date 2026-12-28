/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The offer to undo a delete, and where on the screen it may be. */
import React from 'react';
import {AccessibilityInfo, StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import FloatingDeletedSessionBar from '@components/DeletedSessionBar/FloatingDeletedSessionBar';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';
import type {HeldSessionDelete} from '@src/types/onyx';

type Route = {
  name: string;
  params?: {screen: string; params?: {screen: string}};
  state?: {routes: Array<{name: string}>};
};

let mockHeld: HeldSessionDelete | undefined;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [mockHeld, {status: 'loaded'}],
  default: {connect: jest.fn(), merge: jest.fn()},
}));

let mockTopRoute: Route;
const mockListeners = new Set<() => void>();
jest.mock('@libs/Navigation/navigationRef', () => ({
  __esModule: true,
  default: {
    isReady: () => true,
    getRootState: () => ({routes: [mockTopRoute]}),
    addListener: (_type: string, listener: () => void) => {
      mockListeners.add(listener);
      return () => mockListeners.delete(listener);
    },
  },
}));
let mockPlatform: string;
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => mockPlatform,
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 59, bottom: 34, left: 0, right: 0}),
}));
// Tests resolve iOS files, which is the plain one here, the same as on web.
let mockIsAndroidTabBar: boolean;
jest.mock('@hooks/useBottomTabBarInset', () => {
  type Hook = {default: () => number};
  const flat = jest.requireActual<Hook>('@hooks/useBottomTabBarInset/index');
  const android = jest.requireActual<Hook>(
    '@hooks/useBottomTabBarInset/index.android',
  );
  return {
    __esModule: true,
    default: () => (mockIsAndroidTabBar ? android : flat).default(),
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string, params?: {sessionName: string}) =>
    params ? `${params.sessionName} deleted` : key;
  return {__esModule: true, default: () => ({translate})};
});
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  isHeldByThisRun: ({runID}: HeldSessionDelete) => runID === 'this-run',
  extendUndoWindow: jest.fn(),
  startUndoWindow: jest.fn(),
  undoSessionDelete: jest.fn(),
}));

const held: HeldSessionDelete = {
  userID: 'me',
  sessionId: 's1',
  sessionName: 'Friday',
  runID: 'this-run',
};

const bar = () => screen.queryByTestId('deleted-session-bar');
/** Of the region around the bar, which is what floats. */
const bottom = () => {
  let place = bar();
  while (place && !place.props.accessibilityLiveRegion) {
    place = place.parent;
  }
  const {style} = place?.props as {style: ViewStyle};
  return StyleSheet.flatten(style).bottom;
};

function show(route: Route) {
  mockTopRoute = route;
  return render(<FloatingDeletedSessionBar />);
}

function goTo(route: Route) {
  mockTopRoute = route;
  act(() => {
    mockListeners.forEach(listener => listener());
  });
}

const tabs: Route = {name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR};
const panel = (name: string): Route => ({
  name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
  state: {routes: [{name}]},
});

beforeEach(() => {
  jest.clearAllMocks();
  mockListeners.clear();
  mockPlatform = CONST.PLATFORM.WEB;
  mockIsAndroidTabBar = false;
  mockHeld = held;
});

describe('FloatingDeletedSessionBar', () => {
  it('names the session and takes the delete back', () => {
    show(tabs);
    expect(screen.getByText('Friday deleted')).toBeTruthy();
    fireEvent.press(screen.getByTestId('deleted-session-undo'));
    expect(SessionDelete.undoSessionDelete).toHaveBeenCalledTimes(1);
  });

  it('gives longer while the focus is on it', () => {
    show(tabs);
    fireEvent(screen.getByTestId('deleted-session-undo'), 'focus');
    expect(SessionDelete.extendUndoWindow).toHaveBeenCalledTimes(1);
    fireEvent(screen.getByTestId('deleted-session-undo'), 'blur');
    expect(SessionDelete.startUndoWindow).toHaveBeenCalledTimes(1);
  });

  it('offers nothing for a delete of an earlier run, or of another tab', () => {
    mockHeld = {...held, runID: 'another-run'};
    show(tabs);
    expect(bar()).toBeNull();
  });

  it('is there without a delete, for a screen reader to watch, but empty', () => {
    mockHeld = undefined;
    show(tabs);
    expect(bar()).toBeNull();
    expect(screen.toJSON()).toMatchObject({children: null});
  });

  it('floats above the tabs, and above the home indicator elsewhere', () => {
    show(tabs);
    expect(bottom()).toBe(72 + 16 + 6);
    goTo({name: SCREENS.DAY_OVERVIEW.ROOT});
    expect(bottom()).toBe(34 + 20 + 6);
  });

  it('moves up with the tabs on Android, and by no more elsewhere', () => {
    mockIsAndroidTabBar = true;
    show(tabs);
    expect(bottom()).toBe(72 + 34 + 16 + 6);
    goTo({name: SCREENS.DAY_OVERVIEW.ROOT});
    expect(bottom()).toBe(34 + 20 + 6);
  });

  it('keeps out of the screens drinks are logged on', () => {
    show(panel(SCREENS.RIGHT_MODAL.DRINKING_SESSION));
    expect(bar()).toBeNull();

    // Back from there, the offer is still good.
    goTo(tabs);
    expect(bar()).toBeTruthy();

    // And a panel that is only just opening counts already.
    goTo({
      name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
      params: {screen: SCREENS.RIGHT_MODAL.DRINKING_SESSION},
    });
    expect(bar()).toBeNull();
    goTo(panel(SCREENS.RIGHT_MODAL.SETTINGS));
    expect(bar()).toBeTruthy();
    // The summary of a session is in the same panel.
    goTo({
      name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
      params: {
        screen: SCREENS.RIGHT_MODAL.DRINKING_SESSION,
        params: {screen: SCREENS.DRINKING_SESSION.SUMMARY},
      },
    });
    expect(bar()).toBeNull();
    goTo(tabs);
    expect(bar()).toBeTruthy();
    goTo({name: NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR});
    expect(bar()).toBeNull();
  });

  it('is read out on iOS, which has no live regions', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    show(tabs);
    expect(announce).not.toHaveBeenCalled();
    screen.unmount();

    mockPlatform = CONST.PLATFORM.IOS;
    show(tabs);
    expect(announce).toHaveBeenCalledWith('Friday deleted');
  });
});
