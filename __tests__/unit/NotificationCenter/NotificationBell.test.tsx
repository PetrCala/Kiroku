/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server, it is not a view */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import NotificationBell from '@components/NotificationCenter/NotificationBell';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import Navigation from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {NotificationRecord} from '@src/types/onyx';

let mockLocale = 'en';

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => true,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  __esModule: true,
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => undefined,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    preferredLocale: mockLocale,
    translate: (...args: unknown[]) =>
      jest
        .requireActual<{
          translate: (...all: unknown[]) => string;
        }>('@libs/Localize')
        .translate(mockLocale, ...args),
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@userActions/Friends', () => ({__esModule: true}));
jest.mock('@userActions/Nearby', () => ({
  __esModule: true,
  dismissNearbyMatch: jest.fn(),
}));
jest.mock('@userActions/GroupMembership', () => ({__esModule: true}));
jest.mock('@userActions/SessionInvite', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: ({
    children,
    accessibilityLabel,
    onPress,
    testID,
  }: {
    children: ReactNode;
    accessibilityLabel: string;
    onPress: () => void;
    testID: string;
  }) => {
    const {Pressable} = jest.requireActual<{Pressable: React.ElementType}>(
      'react-native',
    );
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        testID={testID}>
        {children}
      </Pressable>
    );
  },
}));

const settle = () =>
  act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 20);
    });
  });

const items = (count: number): Record<string, NotificationRecord> =>
  Object.fromEntries(
    Array.from({length: count}, (_, index) => [
      `n${index}`,
      {
        id: `n${index}`,
        type: CONST.NOTIFICATIONS.TYPE.FRIEND_REQUEST_ACCEPTED,
        created_at: 1000 + index,
        actor_id: 'ann',
      },
    ]),
  );

async function show(count?: number) {
  if (count !== undefined) {
    await Onyx.set(ONYXKEYS.NOTIFICATIONS, {items: items(count), seen_at: 0});
  }
  render(<NotificationBell />);
  await settle();
}

const label = () =>
  screen.getByTestId('notification-bell').props.accessibilityLabel as string;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockLocale = 'en';
  jest.clearAllMocks();
  await Onyx.clear();
});

it('has no number when the server brought no notifications at all', async () => {
  await show();
  expect(label()).toBe('Notifications');
  expect(screen.queryByTestId('notification-bell-count')).toBeNull();
});

it.each([
  [3, '3', 'Notifications, 3 new', 'Oznámení, nové: 3'],
  [99, '99', 'Notifications, 99 new', 'Oznámení, nové: 99'],
  [120, '99+', 'Notifications, 120 new', 'Oznámení, nové: 120'],
])('says %d in digits and aloud', async (count, digits, english, czech) => {
  await show(count);
  expect(screen.getByText(digits)).toBeTruthy();
  expect(label()).toBe(english);
  screen.unmount();
  mockLocale = 'cs_cz';
  await show(count);
  expect(label()).toBe(czech);
});

it('follows what arrives and what is seen, here or on another device', async () => {
  await show(2);
  expect(label()).toBe('Notifications, 2 new');

  await act(() =>
    Onyx.merge(ONYXKEYS.NOTIFICATIONS, {
      items: {
        late: {
          id: 'late',
          type: CONST.NOTIFICATIONS.TYPE.FRIEND_REQUEST_ACCEPTED,
          created_at: 5000,
          actor_id: 'bob',
        },
      },
    }),
  );
  await settle();
  expect(label()).toBe('Notifications, 3 new');

  // Somebody else's on this device says nothing about mine.
  await act(() => Onyx.merge(ONYXKEYS.NOTIFICATIONS_SEEN_AT, {other: 9000}));
  await settle();
  expect(label()).toBe('Notifications, 3 new');

  await act(() => Onyx.merge(ONYXKEYS.NOTIFICATIONS_SEEN_AT, {me: 1001}));
  await settle();
  expect(label()).toBe('Notifications, 1 new');

  await act(() => Onyx.merge(ONYXKEYS.NOTIFICATIONS, {seen_at: 5000}));
  await settle();
  expect(label()).toBe('Notifications');
  expect(screen.queryByTestId('notification-bell-count')).toBeNull();
});

it('tells the server once what it missed, when the app opens', async () => {
  // Seen on this device, and the call never made it.
  await Onyx.set(ONYXKEYS.NOTIFICATIONS_SEEN_AT, {me: 1001});
  await show(2);
  expect(label()).toBe('Notifications');
  await act(() => Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items: items(3)}));
  await settle();
  expect(jest.mocked(API.makeRequestWithSideEffects).mock.calls).toEqual([
    [SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN, {seenAt: 1001}],
  ]);
});

it('opens the list', async () => {
  await show(1);
  fireEvent.press(screen.getByTestId('notification-bell'));
  expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.NOTIFICATION_CENTER);
});
