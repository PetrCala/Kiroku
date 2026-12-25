/* eslint-disable @typescript-eslint/naming-convention, rulesdir/prefer-actions-set-data -- jest mock factory keys (__esModule) are dictated by Node module shape, and this test seeds Onyx directly to model what the device holds */

/**
 * The sheet a day opens in the enlarged calendar: your own sessions as the
 * cards of the Home feed with `SESSION_FEED` on, the older rows otherwise.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import DayDrillDownSheet from '@components/SessionsCalendar/DayDrillDownSheet';
import useFeatureFlag from '@hooks/useFeatureFlag';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';

type MockProps = {children?: React.ReactNode};

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: jest.fn(() => true),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    // The date's formats are strings of the app.
    translate: (key: string) =>
      key === 'sessionMenu.dayWithYearFormat' ? 'MMM d, yyyy' : key,
    preferredLocale: 'en',
  }),
}));
jest.mock('@hooks/useNow', () => ({__esModule: true, default: () => 1000}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useDrinkProfile', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => true,
}));
jest.mock('react-native-gesture-handler', () => ({
  __esModule: true,
  GestureHandlerRootView: ({children}: MockProps) => children,
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => ({}),
}));
jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({isVisible, children}: MockProps & {isVisible: boolean}) =>
    isVisible ? children : null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
jest.mock('@components/DeletedSessionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SwipeToRevealRow/openSwipeRow', () => ({
  __esModule: true,
  closeOpenSwipeRow: () => undefined,
}));
jest.mock('@components/SessionMenu/useSessionMenu', () => ({
  __esModule: true,
  default: () => ({openMenu: () => undefined, menu: null}),
}));
jest.mock('@libs/openOwnSession', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@userActions/DrinkingSession', () => ({__esModule: true}));
jest.mock('@components/DrinkingSessionOverview', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({
      sessionId,
      readOnly,
    }: {
      sessionId: string;
      readOnly: boolean;
    }) => (
      <Text testID="row">{`${sessionId}${readOnly ? ' read-only' : ''}`}</Text>
    ),
  };
});
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({
      item,
      onOpenMenu,
    }: {
      item: {sessionId: string; session: {name?: string}};
      onOpenMenu?: unknown;
    }) => (
      <Text testID="card">
        {`${item.session.name}${onOpenMenu ? '' : ' without a menu'}`}
      </Text>
    ),
  };
});

const makeSession = (
  start: string,
  session: Partial<DrinkingSession> = {},
): DrinkingSession => ({
  type: CONST.SESSION.TYPES.LIVE,
  start_time: Date.parse(start),
  end_time: Date.parse(start) + 1000,
  timezone: 'Europe/Prague',
  ...session,
});
const SESSIONS: DrinkingSessionList = {
  lunch: makeSession('2026-12-11T12:00:00Z', {name: 'Lunch'}),
  bar: makeSession('2026-12-11T20:00:00Z', {name: 'Bar'}),
  party: makeSession('2026-12-20T18:00:00Z', {name: 'Party'}),
};

const texts = (testID: string) =>
  screen
    .queryAllByTestId(testID)
    .map(({props}) => (props as {children: string}).children);

async function open(date: string, {isOwn = true}: {isOwn?: boolean} = {}) {
  render(
    <DayDrillDownSheet
      userID="me"
      isVisible
      onClose={() => undefined}
      date={date as DateString}
      drinkingSessionData={SESSIONS}
      preferences={{} as Preferences}
      canEdit={isOwn}
    />,
  );
  await act(async () => Promise.resolve());
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.mocked(useFeatureFlag).mockReturnValue(true);
  await act(async () => {
    await Onyx.clear();
  });
});

it("shows your own day as the feed's cards, the latest first", async () => {
  await open('2026-12-11');
  expect(texts('card')).toEqual(['Bar', 'Lunch']);
  expect(texts('row')).toEqual([]);
  expect(screen.getByText('Dec 11, 2026')).toBeTruthy();
});

it('has the running session with its live copy, on its own day only', async () => {
  await act(async () => {
    await Onyx.set(
      ONYXKEYS.ONGOING_SESSION_DATA,
      makeSession('2026-12-20T21:00:00Z', {
        id: 'live',
        name: 'Now',
        ongoing: true,
      }),
    );
  });
  await open('2026-12-20');
  expect(texts('card')).toEqual(['Now without a menu', 'Party']);
  screen.unmount();
  await open('2026-12-11');
  expect(texts('card')).toEqual(['Bar', 'Lunch']);
});

it("keeps the older rows for a friend's day", async () => {
  await open('2026-12-11', {isOwn: false});
  expect(texts('card')).toEqual([]);
  expect(texts('row')).toEqual(['lunch read-only', 'bar read-only']);
  expect(screen.getByText('12-11')).toBeTruthy();
});

it('keeps them for your own while the feed is off', async () => {
  jest.mocked(useFeatureFlag).mockReturnValue(false);
  await open('2026-12-11');
  expect(texts('card')).toEqual([]);
  expect(texts('row')).toEqual(['lunch', 'bar']);
});
