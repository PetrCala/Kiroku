/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A match as a row of the notification list, with the real row and the real
 * texts: what a screen reader says, what works offline, and that Home and the
 * friend's screen say the same.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import NearbyCard from '@components/Nearby/NearbyCard';
import WaitingNotificationRow from '@components/NotificationCenter/WaitingNotificationRow';
import type {NearbyFriendMatch} from '@hooks/useNearbyMatches';
import useWaitingNearbyFriends from '@hooks/useWaitingNotifications/useWaitingNearbyFriends';
import {getNearbyTitle} from '@libs/Nearby/texts';
import Navigation from '@libs/Navigation/Navigation';
import {translate} from '@libs/Localize';
import type {Phrase, PhraseParameters} from '@libs/Localize';
import type {TranslationPaths} from '@src/languages/types';
import * as Nearby from '@userActions/Nearby';
import type {NearbyMatch} from '@src/types/onyx';

type Locale = 'en' | 'cs_cz';
let mockLocale: Locale = 'en';
let mockIsOffline = false;
let mockWaiting: NearbyFriendMatch[] = [];

function mockTranslate<TPath extends TranslationPaths>(
  path: TPath,
  ...params: PhraseParameters<Phrase<TPath>>
): string {
  return translate(mockLocale, path, ...params);
}
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate, preferredLocale: mockLocale}),
}));
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {...actual, __esModule: true, useOnyx: () => [undefined]};
});
jest.mock('@hooks/useNearbyMatches', () => ({
  __esModule: true,
  useWaitingNearbyMatches: () => mockWaiting,
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/usePendingJoinedInvites', () => ({
  __esModule: true,
  default: () => [],
}));
jest.mock('@hooks/usePendingSessionInvites', () => ({
  __esModule: true,
  default: () => [],
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@userActions/Nearby', () => ({
  dismissNearbyMatch: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useThemeStyles', () => mockUi('styles'));
jest.mock('@hooks/useTheme', () => mockUi('theme'));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getLineHeightStyle: () => ({}), getColorStyle: () => ({})}),
}));
jest.mock('@components/Icon', () => mockUi('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/ProfileImage', () => mockUi('nothing'));
jest.mock('@components/Button', () => mockUi('button'));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/Pressable', () => mockUi('pressable'));
jest.mock('@components/OfflineWithFeedback', () => mockUi('frame'));

const NAMES: Record<string, string> = {kuba: 'Kuba', eva: 'Eva'};

const waiting = (
  friendID: string,
  changes: Partial<NearbyMatch> = {},
): NearbyFriendMatch => ({
  friendID,
  match: {at: 1, expires_at: 2, action: 'invite', ...changes},
  // Whoever ended the friendship is in nobody's friends and has no profile.
  isFriend: friendID in NAMES,
  displayName: NAMES[friendID],
});

/** The rows as the list draws them. */
function Rows() {
  return useWaitingNearbyFriends().map(notification => {
    const name = NAMES[notification.actorID ?? ''];
    return (
      <WaitingNotificationRow
        key={notification.key}
        notification={notification}
        profile={name ? {display_name: name, photo_url: ''} : undefined}
        // The pause after the rows move is the list's, and tested there.
        onAnswer={giveAnswer => giveAnswer()}
      />
    );
  });
}

const label = (testID: string): unknown =>
  screen.getByTestId(testID).props.accessibilityLabel;

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = 'en';
  mockIsOffline = false;
  mockWaiting = [];
});

describe.each<[Locale, string[][]]>([
  [
    'en',
    [
      ['Kuba, Might be nearby', 'Join, Kuba', 'Not now, Kuba'],
      ['Eva, Would like to join your session', 'Open, Eva', 'Not now, Eva'],
      [
        'Someone, Might be nearby. Their session is over',
        'Open, Someone',
        'Dismiss, Someone',
      ],
    ],
  ],
  [
    'cs_cz',
    [
      ['Kuba, Je možná poblízku', 'Připojit se, Kuba', 'Teď ne, Kuba'],
      ['Eva, Chce se připojit k vaší relaci', 'Otevřít, Eva', 'Teď ne, Eva'],
      [
        'Někdo, Je možná poblízku. Relace už skončila',
        'Otevřít, Někdo',
        'Zavřít, Někdo',
      ],
    ],
  ],
])('in %s', (locale, spoken) => {
  it('says each name once, on the row and on both buttons', () => {
    mockLocale = locale;
    mockWaiting = [
      waiting('kuba'),
      waiting('eva', {asked_by_friend: true}),
      waiting('gone', {ended: true}),
    ];
    render(<Rows />);
    expect(
      ['friend_nearby:kuba', 'friend_nearby_ask:eva', 'friend_nearby:gone'].map(
        key => [
          label(`notification-open-${key}`),
          label(`notification-accept-${key}`),
          label(`notification-decline-${key}`),
        ],
      ),
    ).toEqual(spoken);
  });

  it.each<[string, Partial<NearbyMatch>]>([
    ['who is gone', {ended: true}],
    ['who asked and is gone', {ended: true, asked_by_friend: true}],
  ])('says what Home and the screen say of somebody %s', (_name, changes) => {
    mockLocale = locale;
    const gone = waiting('gone', changes);
    mockWaiting = [gone];
    const over = translate(locale, 'nearbyFriends.match.ended');
    // The title of the friend's screen, whose text says it's over as well.
    const title = getNearbyTitle(gone.match, undefined, mockTranslate);
    render(<NearbyCard />);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText(over)).toBeTruthy();
    screen.unmount();

    render(<Rows />);
    const about = translate(locale, 'nearbyFriends.match.listText');
    expect(screen.getByText(`${about}. ${over}`)).toBeTruthy();
  });
});

it('opens the friend offline, and keeps "Not now" for a connection', () => {
  mockIsOffline = true;
  mockWaiting = [waiting('kuba')];
  render(<Rows />);
  fireEvent.press(
    screen.getByTestId('notification-decline-friend_nearby:kuba'),
  );
  expect(Nearby.dismissNearbyMatch).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('notification-accept-friend_nearby:kuba'));
  expect(Navigation.navigate).toHaveBeenCalledWith('nearby/kuba');
});
