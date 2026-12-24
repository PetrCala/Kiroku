/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A session that couldn't be started on this device, from the start button and
 * from a day in the calendar: the user is told so, and the loader that covers
 * the screen meanwhile goes away.
 */
import React from 'react';
import {act, render, renderHook} from '@testing-library/react-native';
import StartSessionButtonAndPopover from '@components/StartSessionButtonAndPopover';
import useStartEditSessionForDate from '@hooks/useStartEditSessionForDate';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  getNewSessionToEdit: jest.fn(),
  navigateToEditSessionScreen: jest.fn(),
  navigateToOngoingSessionScreen: jest.fn(),
  setIsCreatingNewSession: jest.fn(),
  startLiveDrinkingSession: jest.fn(),
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({
    createMenuPositionSidebar: () => ({}),
    popoverMenuItem: {paddingHorizontal: 0, paddingVertical: 0},
  }),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({timezone: {selected: 'Europe/Prague'}}),
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  useIsLeavingLiveSession: () => false,
}));
type MenuProps = {
  menuItems: Array<{icon: unknown; onSelected: () => Promise<void>}>;
};
let mockMenuProps: MenuProps | undefined;
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => {
    mockMenuProps = props;
    return null;
  },
}));
jest.mock('@components/FloatingActionButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/DrinkingSessionUtils', () => ({
  __esModule: true,
  // The kind of session an item starts, to find the item by.
  getIconForSession: (type: string) => type,
  getSessionTypeDescription: () => 'description',
  getSessionTypeTitle: () => 'title',
}));

const error = new Error('No room on the device');

/** What the full-screen loader says in the end, or null when it's gone. */
const loadingText = () => jest.mocked(App.setLoadingText).mock.lastCall?.[0];

beforeEach(() => {
  jest.clearAllMocks();
});

it('says that a live session couldn’t be started, and takes the loader away', async () => {
  jest.mocked(DS.startLiveDrinkingSession).mockRejectedValue(error);
  render(<StartSessionButtonAndPopover />);

  await act(async () => {
    await mockMenuProps?.menuItems
      .find(({icon}) => icon === CONST.SESSION.TYPES.LIVE)
      ?.onSelected();
  });

  expect(App.setLoadingText).toHaveBeenCalledWith('liveSessionScreen.loading');
  expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
    ERRORS.SESSION.START_FAILED,
    error,
  );
  expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
  expect(loadingText()).toBeNull();
});

it('leaves the loader to the live screen when the session starts', async () => {
  jest.mocked(DS.startLiveDrinkingSession).mockResolvedValue('session');
  render(<StartSessionButtonAndPopover />);

  await act(async () => {
    await mockMenuProps?.menuItems
      .find(({icon}) => icon === CONST.SESSION.TYPES.LIVE)
      ?.onSelected();
  });

  expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
  expect(loadingText()).toBe('liveSessionScreen.loading');
});

it('says that a session for a past day couldn’t be started', async () => {
  jest.mocked(DS.getNewSessionToEdit).mockRejectedValue(error);
  const {result} = renderHook(() => useStartEditSessionForDate());

  await act(async () => {
    result.current(new Date());
    await Promise.resolve();
  });

  expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
    ERRORS.SESSION.START_FAILED,
    error,
  );
  expect(loadingText()).toBeNull();
});
