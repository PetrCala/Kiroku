/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Settings > Preferences > Start of the day (docs/day-boundary.md): it opens on
 * the hour in force, stores another one on Save and leaves, and stores nothing
 * without a change. Its row and the screen are only there with the flag on.
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import DayStartScreen from '@screens/Settings/Preferences/DayStartScreen';
import PreferencesScreen from '@screens/Settings/Preferences/PreferencesScreen';
import Navigation from '@libs/Navigation/Navigation';
import * as DayBoundaryActions from '@userActions/DayBoundary';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';

let mockIsEnabled = true;
let mockOwnHour: DayStartHour = 0;
let mockOngoingSession: DrinkingSession | undefined;
let mockHasAccountLoaded = true;

function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
function mockNothing() {
  return {__esModule: true, default: () => null};
}
const mockSession = (start: number, beers: number): DrinkingSession => ({
  start_time: start,
  end_time: start + 60 * 60 * 1000,
  timezone: 'Etc/UTC',
  type: 'live',
  drinks: {[start]: {beer: beers}},
});
const mockSessions = {
  evening: mockSession(Date.UTC(2026, 11, 11, 20, 30), 5),
  night: mockSession(Date.UTC(2026, 11, 12, 1, 30), 2),
};
const mockPreferences: {
  units_to_colors: Record<string, number>;
  drinks_to_units: Record<string, number>;
  day_start_hour?: DayStartHour;
} = {
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1, other: 1},
};

// Worklets' native part can't start here.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: (key: string) => {
    const values: Record<string, unknown> = {
      sessionsLoadedFrom: {me: 0},
      ongoingSessionData: mockOngoingSession,
      isLoadingApp: false,
      userDataHydrated: mockHasAccountLoaded,
    };
    return [values[key], {status: 'loaded'}];
  },
}));
jest.mock('@userActions/DayBoundary', () => ({setDayStartHour: jest.fn()}));
jest.mock('@userActions/User', () => ({
  getDefaultPreferences: () => mockPreferences,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {dismissModal: jest.fn(), goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag === 'DAY_BOUNDARY' && mockIsEnabled,
}));
jest.mock('@hooks/useOwnDayStartHour', () => ({
  __esModule: true,
  default: () => mockOwnHour,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@hooks/useToday', () => ({
  __esModule: true,
  default: () => Date.UTC(2026, 11, 14, 12),
}));
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{default: unknown}>(
    '../../utils/translateEn',
  );
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 812, windowWidth: 375}),
}));
jest.mock('@hooks/useSingleExecution', () => ({
  __esModule: true,
  default: () => ({singleExecution: (action: () => void) => action}),
}));
jest.mock('@hooks/useWaitForNavigation', () => ({
  __esModule: true,
  default: () => (action: () => void) => action,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock('@components/BottomActionBar', () => mockChildren());
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/MenuItemGroup', () => mockChildren());
jest.mock('@components/Section', () => mockChildren());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
// Both are a button with a text here, and the row has its description too.
function mockPressable() {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      title,
      description,
      onPress,
      testID,
    }: {
      text?: string;
      title?: string;
      description?: string;
      onPress: () => void;
      testID?: string;
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
        <Text>{[text, title, description].filter(Boolean).join(' ')}</Text>
      </Pressable>
    ),
  };
}
jest.mock('@components/Button', () => mockPressable());
jest.mock('@components/MenuItem', () => mockPressable());

const SAVE = 'day-boundary-settings-save';
const VALUE = 'day-boundary-picker-value';
const EFFECT = 'day-boundary-effect';
const ROW = 'preferences-day-start';

const press = (testID: string, times = 1) => {
  for (let i = 0; i < times; i++) {
    fireEvent.press(screen.getByTestId(testID));
  }
};
const tile = (side: 'left' | 'right') =>
  screen.getByTestId(`day-boundary-tile-${side}`, {
    includeHiddenElements: true,
  });
const setHour = jest.mocked(DayBoundaryActions.setDayStartHour);
const goBack = jest.mocked(Navigation.goBack);

beforeEach(() => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockOwnHour = CONST.DAY_BOUNDARY.MIDNIGHT;
  delete mockPreferences.day_start_hour;
  mockOngoingSession = undefined;
  mockHasAccountLoaded = true;
});

describe('the screen', () => {
  it('opens on the hour in force', () => {
    mockOwnHour = 4;
    render(<DayStartScreen />);
    expect(screen.getByTestId(VALUE)).toHaveTextContent('04:00');
    expect(screen.getByTestId(EFFECT)).toHaveTextContent('Nothing changes.');
  });

  it('has midnight for somebody who has not chosen', () => {
    render(<DayStartScreen />);
    expect(screen.getByTestId(VALUE)).toHaveTextContent('00:00');
    expect(tile('left')).toHaveTextContent('115');
    expect(tile('right')).toHaveTextContent('122');
  });

  it('shows what another hour does before it is saved', () => {
    render(<DayStartScreen />);
    press('day-boundary-picker-more', 2);
    expect(screen.getByTestId(VALUE)).toHaveTextContent('02:00');
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      '1 of your sessions moves to the day before. Latest: Saturday 12 December, 01:30.',
    );
    expect(tile('left')).toHaveTextContent('117');
    expect(setHour).not.toHaveBeenCalled();
  });

  it('counts back from the hour in force', () => {
    mockOwnHour = 2;
    render(<DayStartScreen />);
    press('day-boundary-picker-less', 1);
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      '1 of your sessions moves to the day after. Latest: Saturday 12 December, 01:30.',
    );
  });

  it('has the drinks of a running session, as the calendar does', () => {
    mockOngoingSession = {
      ...mockSessions.night,
      id: 'night',
      ongoing: true,
      drinks: {[mockSessions.night.start_time]: {beer: 3}},
    };
    render(<DayStartScreen />);
    expect(tile('right')).toHaveTextContent('123');
  });

  it('stores the hour and leaves', () => {
    const {rerender} = render(<DayStartScreen />);
    press('day-boundary-picker-more', 6);
    press(SAVE);
    expect(setHour.mock.calls).toEqual([[6]]);
    expect(goBack).toHaveBeenCalledTimes(1);

    // It's in force at once, and the text doesn't change on the way out.
    mockOwnHour = 6;
    rerender(<DayStartScreen />);
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      '1 of your sessions moves to the day before. Latest: Saturday 12 December, 01:30.',
    );
  });

  it('stores midnight for somebody who had not chosen, so nothing asks again', () => {
    render(<DayStartScreen />);
    press(SAVE);
    expect(setHour.mock.calls).toEqual([[0]]);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('leaves midnight alone while another device may have chosen', () => {
    mockHasAccountLoaded = false;
    render(<DayStartScreen />);
    press(SAVE);
    expect(setHour).not.toHaveBeenCalled();
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('stores an hour somebody picked, whatever has loaded', () => {
    mockHasAccountLoaded = false;
    render(<DayStartScreen />);
    press('day-boundary-picker-more');
    press('day-boundary-picker-less');
    press(SAVE);
    expect(setHour.mock.calls).toEqual([[0]]);
  });

  it('stores nothing without a change', () => {
    mockOwnHour = 6;
    mockPreferences.day_start_hour = 6;
    render(<DayStartScreen />);
    press('day-boundary-picker-more');
    press('day-boundary-picker-less');
    press(SAVE);
    expect(setHour).not.toHaveBeenCalled();
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('is not there with the flag off', () => {
    mockIsEnabled = false;
    render(<DayStartScreen />);
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(screen.queryByTestId(SAVE)).toBeNull();
  });
});

describe('its row in Preferences', () => {
  const renderPreferences = () => {
    const props = {
      route: {params: undefined},
      navigation: {},
    } as unknown as React.ComponentProps<typeof PreferencesScreen>;
    // eslint-disable-next-line react/jsx-props-no-spreading
    render(<PreferencesScreen {...props} />);
  };

  it('says the hour in force and leads to the screen', () => {
    mockOwnHour = 6;
    renderPreferences();
    expect(screen.getByTestId(ROW)).toHaveTextContent('Start of the day 06:00');
    press(ROW);
    expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.SETTINGS_DAY_START);
  });

  it('is not there with the flag off', () => {
    mockIsEnabled = false;
    renderPreferences();
    expect(screen.queryByTestId(ROW)).toBeNull();
    // The other rows are.
    expect(screen.getByText(/Theme/)).toBeTruthy();
  });
});
