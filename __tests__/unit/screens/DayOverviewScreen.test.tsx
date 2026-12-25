/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Which list a day in a calendar opens: your own days the list of all your
 * sessions, a friend's the days one by one, and yours too while the feed is off
 * (docs/session-feed.md, 9).
 */
import React from 'react';
import type {ComponentProps, ComponentType, ReactNode} from 'react';
import {act, render, screen} from '@testing-library/react-native';
import DayOverviewScreen from '@screens/DayOverview/DayOverviewScreen';

let mockIsFeedOn = true;
type ListProps = {
  day: string;
  onReady: () => void;
  onDayChange: (day: string) => void;
};
let mockList: ListProps | undefined;
let mockPicker: {initialDate: Date} | undefined;

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => mockIsFeedOn,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn()},
  useOnyx: () => [undefined],
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: () => ({preferences: {}, isLoading: false}),
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: () => ({data: {}, isLoading: false, isFetchingOlderMonths: false}),
}));
jest.mock('@hooks/useReadyAfterScreenTransition', () => ({
  __esModule: true,
  default: () => ({isReady: true, onEntryTransitionEnd: jest.fn()}),
}));
jest.mock('@hooks/useStartEditSessionForDate', () => ({
  __esModule: true,
  default: () => jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));

type AnyView = Record<
  'View' | 'Text',
  ComponentType<{testID?: string; children?: ReactNode}>
>;
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => {
  const {Text} = jest.requireActual<AnyView>('react-native');
  return {
    __esModule: true,
    default: ({title}: {title: string}) => <Text testID="title">{title}</Text>,
  };
});
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OwnSessionList', () => {
  const {View} = jest.requireActual<AnyView>('react-native');
  return {
    __esModule: true,
    default: (props: ListProps) => {
      mockList = props;
      return <View testID="own-list" />;
    },
  };
});
jest.mock('@components/OwnSessionList/OwnSessionListSkeleton', () => {
  const {View} = jest.requireActual<AnyView>('react-native');
  return {__esModule: true, default: () => <View testID="own-skeleton" />};
});
jest.mock('@components/SessionsCalendar', () => {
  const {View} = jest.requireActual<AnyView>('react-native');
  return {__esModule: true, default: () => <View testID="day-list" />};
});
jest.mock('@components/DateSelectorModal', () => ({
  __esModule: true,
  default: (props: {initialDate: Date}) => {
    mockPicker = props;
    return null;
  },
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{Pressable: ComponentType}>(
    'react-native',
  );
  return {__esModule: true, PressableWithFeedback: Pressable};
});

type ScreenProps = ComponentProps<typeof DayOverviewScreen>;
const open = (userID: string) =>
  render(
    <DayOverviewScreen
      navigation={{} as ScreenProps['navigation']}
      route={
        {
          params: {userID, date: '2026-12-11'},
        } as unknown as ScreenProps['route']
      }
    />,
  );
const HIDDEN = {includeHiddenElements: true};
const has = (testID: string) => screen.queryByTestId(testID, HIDDEN) !== null;
const addButton = () =>
  screen.queryByLabelText('dayOverviewScreen.addSessionExplained');

beforeEach(() => {
  mockIsFeedOn = true;
  mockList = undefined;
  mockPicker = undefined;
});

describe('DayOverviewScreen', () => {
  it('opens all of your own sessions at the day', () => {
    open('me');
    expect(screen.getByTestId('title')).toHaveTextContent('ownSessions.title');
    expect(has('own-list')).toBe(true);
    expect(has('day-list')).toBe(false);
    expect(mockList?.day).toBe('2026-12-11');

    // Behind its skeleton until it's at the day.
    expect(has('own-skeleton')).toBe(true);
    expect(addButton()).toBeNull();
    act(() => mockList?.onReady());
    expect(has('own-skeleton')).toBe(false);
    expect(addButton()).toBeTruthy();
  });

  it('adds a session on the day you are at', () => {
    open('me');
    act(() => mockList?.onReady());
    expect(mockPicker?.initialDate.getDate()).toBe(11);
    act(() => mockList?.onDayChange('2026-12-02'));
    expect(mockPicker?.initialDate.getDate()).toBe(2);
  });

  it("keeps the days one by one in a friend's calendar", () => {
    open('ann');
    expect(screen.getByTestId('title')).toHaveTextContent(
      'calendar.fullscreenTitle',
    );
    expect(has('day-list')).toBe(true);
    expect(has('own-list')).toBe(false);
    expect(addButton()).toBeNull();
  });

  it('keeps them in yours while the feed is off', () => {
    mockIsFeedOn = false;
    open('me');
    expect(has('day-list')).toBe(true);
    expect(has('own-list')).toBe(false);
    expect(has('own-skeleton')).toBe(false);
  });
});
