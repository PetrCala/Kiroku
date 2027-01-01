/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Starting a session from the start button and from a day in the calendar: when
 * and where it starts, and what happens when it can't be. The user is told so
 * then, and the loader that covers the screen meanwhile goes away.
 */
import React from 'react';
import {act, render, renderHook} from '@testing-library/react-native';
import StartSessionButtonAndPopover from '@components/StartSessionButtonAndPopover';
import useStartEditSessionForDate from '@hooks/useStartEditSessionForDate';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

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
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  useIsLeavingLiveSession: () => false,
}));
// What the button does with its flag on has tests of its own.
jest.mock('@hooks/useHomeDayMenu', () => ({
  __esModule: true,
  default: () => ({menuItems: [], dayList: null}),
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
  // Midnight in Tokyo, wherever this runs.
  getDayEntryStart: (day: string) => ({
    startTime: Date.parse(`${day}T00:00:00+09:00`),
    timezone: 'Asia/Tokyo',
  }),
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
    result.current('2026-12-10' as DateString, 'day_list');
    await Promise.resolve();
  });

  expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
    ERRORS.SESSION.START_FAILED,
    error,
  );
  expect(loadingText()).toBeNull();
});

it('starts a session for a day at the start of that day', async () => {
  jest.mocked(DS.getNewSessionToEdit).mockResolvedValue({
    id: 's1',
  } as DrinkingSession);
  const {result} = renderHook(() => useStartEditSessionForDate());

  await act(async () => {
    result.current('2026-12-10' as DateString, 'day_list');
    await Promise.resolve();
  });

  expect(DS.getNewSessionToEdit).toHaveBeenCalledWith(
    {uid: 'me'},
    new Date('2026-12-10T00:00:00+09:00'),
    'Asia/Tokyo',
    'day_list',
  );
});

it('starts one session for a day that is clicked twice', async () => {
  jest.mocked(DS.getNewSessionToEdit).mockResolvedValue({
    id: 's1',
  } as DrinkingSession);
  const {result} = renderHook(() => useStartEditSessionForDate());

  await act(async () => {
    result.current('2026-12-10' as DateString, 'calendar_tap');
    result.current('2026-12-10' as DateString, 'calendar_tap');
    await Promise.resolve();
  });
  expect(DS.getNewSessionToEdit).toHaveBeenCalledTimes(1);

  await act(async () => {
    result.current('2026-12-10' as DateString, 'calendar_tap');
    await Promise.resolve();
  });
  expect(DS.getNewSessionToEdit).toHaveBeenCalledTimes(2);
});

// At this instant it's the 15th by `Date` wherever these tests run.
it.each<[SelectedTimezone, string]>([
  ['Europe/Prague', '2026-12-15'],
  ['Pacific/Pago_Pago', '2026-12-14'],
  ['Pacific/Kiritimati', '2026-12-16'],
])('starts a past session today, on a phone in %s', async (zone, today) => {
  jest.useFakeTimers({now: new Date('2026-12-15T10:30:00Z')});
  const spy = jest
    .spyOn(TimezoneUtils, 'getDeviceTimezone')
    .mockReturnValue(zone);
  try {
    jest.mocked(DS.getNewSessionToEdit).mockResolvedValue({
      id: 's1',
    } as DrinkingSession);
    render(<StartSessionButtonAndPopover />);

    await act(async () => {
      await mockMenuProps?.menuItems
        .find(({icon}) => icon === CONST.SESSION.TYPES.EDIT)
        ?.onSelected();
    });

    expect(DS.getNewSessionToEdit).toHaveBeenCalledWith(
      {uid: 'me'},
      new Date(`${today}T00:00:00+09:00`),
      'Asia/Tokyo',
      'plus_edit',
    );
  } finally {
    spy.mockRestore();
    jest.useRealTimers();
  }
});
