/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The picker behind the day overview's plus button: which day it opens on, how
 * far it reaches, and what a picked day is handed over as. The list under it
 * has its own tests.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import DayOverviewScreen from '@screens/DayOverview/DayOverviewScreen';

type PickerProps = {
  initialDate: Date;
  maxDate: Date;
  onApply: (date: Date) => void;
};
const mockPicker = jest.fn<null, [PickerProps]>(() => null);
jest.mock('@components/DateSelectorModal', () => ({
  __esModule: true,
  default: (props: PickerProps) => mockPicker(props),
}));
const mockStartEditSessionForDate = jest.fn();
jest.mock('@hooks/useStartEditSessionForDate', () => ({
  __esModule: true,
  default: () => mockStartEditSessionForDate,
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
  useOnyx: () => [undefined],
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useReadyAfterScreenTransition', () => ({
  __esModule: true,
  default: () => ({isReady: false, onEntryTransitionEnd: jest.fn()}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionsCalendar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OwnSessionList', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OwnSessionList/OwnSessionListSkeleton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
jest.mock('@screens/DayOverview/DayOverviewSkeleton', () => ({
  __esModule: true,
  default: () => null,
}));

function openOn(date: string) {
  const Screen = DayOverviewScreen as React.ComponentType<{route: unknown}>;
  render(<Screen route={{params: {userID: 'me', date}}} />);
}

function picker(): PickerProps {
  const [props] = mockPicker.mock.lastCall ?? [];
  if (!props) {
    throw new Error('The picker was never drawn');
  }
  return props;
}

const localDay = (date: Date) => [date.getMonth() + 1, date.getDate()];

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({now: new Date(2026, 11, 15, 23, 59, 30)});
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the day overview's date picker", () => {
  it('opens on the day in view, reaches to today, and moves on at midnight', () => {
    openOn('2026-12-10');
    expect(localDay(picker().initialDate)).toEqual([12, 10]);
    expect(localDay(picker().maxDate)).toEqual([12, 15]);

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(localDay(picker().initialDate)).toEqual([12, 10]);
    expect(localDay(picker().maxDate)).toEqual([12, 16]);
  });

  it('opens on today when the day in view is after it, further east', () => {
    openOn('2026-12-16');
    expect(localDay(picker().initialDate)).toEqual([12, 15]);
    expect(localDay(picker().maxDate)).toEqual([12, 15]);
  });

  it('hands over the day that was picked', () => {
    openOn('2026-12-10');
    act(() => picker().onApply(new Date(2026, 11, 9)));
    expect(mockStartEditSessionForDate).toHaveBeenCalledWith(
      '2026-12-09',
      'day_list',
    );
  });
});
