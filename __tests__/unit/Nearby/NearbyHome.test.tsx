/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** What nearby friends puts on Home, over other screens and behind the bell. */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react-native';
import React from 'react';
import NearbyBanner from '@components/Nearby/NearbyBanner';
import NearbyCard from '@components/Nearby/NearbyCard';
import NearbyHomeLine from '@components/Nearby/NearbyHomeLine';
import useLocationAccess from '@hooks/useLocationAccess';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useWaitingNearbyFriends from '@hooks/useWaitingNotifications/useWaitingNearbyFriends';
import {hideNotices} from '@libs/Nearby/notifications';
import {setLocationProblem} from '@libs/Nearby/locationProblem';
import Navigation from '@libs/Navigation/Navigation';
import * as Nearby from '@userActions/Nearby';
import type {NearbyMatch} from '@src/types/onyx';

type Waiting = {
  friendID: string;
  match: NearbyMatch;
  isFriend: boolean;
  displayName?: string;
};

let mockWaiting: Waiting[] = [];
let mockInvites: Array<{sessionId: string}> = [];
let mockJoinedInvites: Array<{joined_id: string}> = [];
let mockIsOffline = false;
let mockAccess: string | undefined = 'precise';
let mockTakesPart = true;
let mockRoute = '/profile/kuba';

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {...actual, __esModule: true, useOnyx: () => [undefined]};
});
jest.mock('@hooks/useNearbyMatches', () => ({
  __esModule: true,
  default: () => mockWaiting,
  useWaitingNearbyMatches: () => mockWaiting,
}));
jest.mock('@hooks/usePendingSessionInvites', () => ({
  __esModule: true,
  default: () => mockInvites,
}));
jest.mock('@hooks/usePendingJoinedInvites', () => ({
  __esModule: true,
  default: () => mockJoinedInvites,
}));
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({
    takesPart: mockTakesPart,
    pickedFriendIDs: ['kuba', 'eva', 'tom', 'jan'],
  }),
}));
jest.mock('@hooks/useLocationAccess', () => ({
  __esModule: true,
  default: jest.fn(() => ({access: mockAccess})),
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@userActions/Nearby', () => ({
  dismissNearbyMatch: jest.fn(() => Promise.resolve()),
  turnOffNearby: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), getActiveRoute: () => mockRoute},
}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useLocalize', () => mockUi('localize'));
jest.mock('@hooks/useThemeStyles', () => mockUi('styles'));
jest.mock('@hooks/useTheme', () => mockUi('theme'));
jest.mock('@components/Icon', () => mockUi('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/ProfileImage', () => mockUi('nothing'));
jest.mock('@components/Button', () => mockUi('button'));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/Pressable', () => mockUi('pressable'));
jest.mock('@components/PushNotifications/ForegroundBanner', () =>
  mockUi('banner'),
);

const mockDismiss = jest.mocked(Nearby.dismissNearbyMatch);
const mockNavigate = jest.mocked(Navigation.navigate);

/** What `useSteadyPress` counts from. */
let clock = 0;
let clockSpy: jest.SpyInstance;
let nextAt = 1000;
/** A match nobody has seen yet. */
const waiting = (
  friendID: string,
  displayName?: string,
  changes: Partial<NearbyMatch> = {},
): Waiting => {
  nextAt += 1;
  return {
    friendID,
    isFriend: true,
    displayName,
    match: {at: nextAt, expires_at: nextAt + 1, action: 'invite', ...changes},
  };
};

beforeEach(() => {
  jest.clearAllMocks();
  clock = 0;
  clockSpy = jest.spyOn(performance, 'now').mockImplementation(() => clock);
  mockWaiting = [];
  mockJoinedInvites = [];
  mockInvites = [];
  mockIsOffline = false;
  mockAccess = 'precise';
  mockTakesPart = true;
  mockRoute = '/profile/kuba';
  act(() => {
    hideNotices();
    setLocationProblem(undefined);
  });
});

afterEach(() => clockSpy.mockRestore());

describe('the card', () => {
  it('is not there without a match', () => {
    render(<NearbyCard />);
    expect(screen.queryByTestId('nearby-card')).toBeNull();
  });

  it('names the friend, and opens their screen', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    render(<NearbyCard />);
    expect(
      screen.getByText('nearbyFriends.match.title:{"displayName":"Kuba"}'),
    ).toBeTruthy();
    expect(screen.getByText('nearbyFriends.match.startShared')).toBeTruthy();
    fireEvent.press(screen.getByTestId('nearby-match-accept-kuba'));
    expect(mockNavigate).toHaveBeenCalledWith('nearby/kuba');
  });

  it.each<[string, Partial<NearbyMatch>, string]>([
    ['a friend in a shared session', {action: 'ask'}, 'askToJoin'],
    ['a friend who asked', {asked_by_friend: true}, 'wantsToJoin'],
    ['a session that is over', {ended: true}, 'ended'],
  ])('says what there is to do for %s', (_name, changes, line) => {
    mockWaiting = [waiting('kuba', 'Kuba', changes)];
    render(<NearbyCard />);
    expect(screen.getByText(`nearbyFriends.match.${line}`)).toBeTruthy();
  });

  it.each<[string, Partial<NearbyMatch>]>([
    ['a session that is over', {ended: true}],
    ['a friend who wants to be let in', {asked_by_friend: true}],
  ])('does not say Join for %s', (_name, changes) => {
    mockWaiting = [waiting('kuba', 'Kuba', changes)];
    render(<NearbyCard />);
    expect(screen.getByText('nearbyFriends.match.open')).toBeTruthy();
    expect(screen.queryByText('nearbyFriends.match.join')).toBeNull();
  });

  it.each<[string, Partial<NearbyMatch>, string]>([
    ['answers an offer', {}, 'notNow'],
    ['only puts away a session that is over', {ended: true}, 'dismiss'],
  ])('says out loud that the round button %s', (_name, changes, label) => {
    mockWaiting = [waiting('kuba', 'Kuba', changes)];
    render(<NearbyCard />);
    expect(
      screen.getByTestId('nearby-match-decline-kuba').props.accessibilityLabel,
    ).toBe(
      `nearbyFriends.match.${label}: nearbyFriends.match.title:{"displayName":"Kuba"}`,
    );
  });

  it('leaves the first line to the name of a friend who asked', () => {
    mockWaiting = [
      waiting('tomas', 'Tomáš Novotný', {asked_by_friend: true}),
      waiting('eva', undefined, {asked_by_friend: true}),
      // Over, so nobody wants to join any more.
      waiting('jan', 'Jan', {asked_by_friend: true, ended: true}),
    ];
    render(<NearbyCard />);
    fireEvent.press(screen.getByTestId('nearby-card-toggle'));
    expect(screen.getByText('Tomáš Novotný')).toBeTruthy();
    expect(screen.getByText('nearbyFriends.match.someone')).toBeTruthy();
    expect(
      screen.getByText('nearbyFriends.match.title:{"displayName":"Jan"}'),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'nearbyFriends.match.askedTitle:{"displayName":"Jan"}',
      ),
    ).toBeNull();
    // A screen reader still gets it as a sentence, once.
    expect(
      screen.getByLabelText(
        'nearbyFriends.match.askedTitle:{"displayName":"Tomáš Novotný"}',
      ),
    ).toBeTruthy();
  });

  it('gives a long name a second line, not to cut off what it says', () => {
    mockWaiting = [waiting('tomas', 'Tomáš Novotný')];
    render(<NearbyCard />);
    const title = screen.getByText(/nearbyFriends\.match\.title/);
    expect(title.props.numberOfLines).toBe(2);
  });

  it('does without a name until the profile is here', () => {
    mockWaiting = [waiting('kuba')];
    render(<NearbyCard />);
    expect(screen.getByText('nearbyFriends.match.titleGeneric')).toBeTruthy();
  });

  it('has a row for somebody who is nobody to the user any more', () => {
    mockWaiting = [
      {...waiting('kuba', undefined, {ended: true}), isFriend: false},
      waiting('eva'),
    ];
    render(<NearbyCard />);
    // Their profile isn't asked for behind their back.
    expect(useMissingProfiles).toHaveBeenLastCalledWith(['eva']);
    mockWaiting = [mockWaiting[0]];
    screen.rerender(<NearbyCard />);
    expect(screen.getByText('nearbyFriends.match.titleGeneric')).toBeTruthy();
    expect(screen.getByText('nearbyFriends.match.ended')).toBeTruthy();
    // The rows have just moved.
    clock = 400;
    fireEvent.press(screen.getByTestId('nearby-match-decline-kuba'));
    expect(mockDismiss).toHaveBeenCalledWith('kuba');
  });

  it('folds several into one row that opens', () => {
    mockWaiting = [waiting('kuba', 'Kuba'), waiting('eva', 'Eva')];
    render(<NearbyCard />);
    expect(
      screen.getByText('nearbyFriends.match.count:{"count":2}'),
    ).toBeTruthy();
    expect(screen.getByText('Kuba, Eva')).toBeTruthy();
    expect(screen.queryByTestId('nearby-match-eva')).toBeNull();
    fireEvent.press(screen.getByTestId('nearby-card-toggle'));
    expect(screen.getByTestId('nearby-match-eva')).toBeTruthy();
    expect(screen.getByTestId('nearby-match-kuba')).toBeTruthy();
  });

  it('answers one friend when a double tap moves the next under the finger', () => {
    mockWaiting = [waiting('kuba', 'Kuba'), waiting('eva', 'Eva')];
    render(<NearbyCard />);
    fireEvent.press(screen.getByTestId('nearby-card-toggle'));
    clock = 1000;
    fireEvent.press(screen.getByTestId('nearby-match-decline-kuba'));
    mockWaiting = [mockWaiting[1]];
    screen.rerender(<NearbyCard />);
    clock = 1200;
    fireEvent.press(screen.getByTestId('nearby-match-decline-eva'));
    fireEvent.press(screen.getByTestId('nearby-match-accept-eva'));
    expect(mockDismiss.mock.calls).toEqual([['kuba']]);
    expect(mockNavigate).not.toHaveBeenCalled();
    clock = 1400;
    fireEvent.press(screen.getByTestId('nearby-match-decline-eva'));
    expect(mockDismiss).toHaveBeenLastCalledWith('eva');
  });

  it.each([
    ['to a session', [{sessionId: 'session-of-eva'}], []],
    ['to join sessions', [], [{joined_id: 'link-of-eva'}]],
  ])(
    'waits when an invite %s above it goes and it comes up under the finger',
    (_, invites, joinedInvites) => {
      mockWaiting = [waiting('kuba', 'Kuba')];
      mockInvites = invites;
      mockJoinedInvites = joinedInvites;
      render(<NearbyCard />);
      clock = 1000;
      mockInvites = [];
      mockJoinedInvites = [];
      screen.rerender(<NearbyCard />);
      clock = 1200;
      fireEvent.press(screen.getByTestId('nearby-match-decline-kuba'));
      expect(mockDismiss).not.toHaveBeenCalled();
      clock = 1400;
      fireEvent.press(screen.getByTestId('nearby-match-decline-kuba'));
      expect(mockDismiss).toHaveBeenCalledWith('kuba');
    },
  );

  it('says so when "Not now" did not get through', async () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    mockDismiss.mockRejectedValueOnce(new Error('refused'));
    render(<NearbyCard />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('nearby-match-decline-kuba'));
      await Promise.resolve();
    });
    expect(mockDismiss).toHaveBeenCalledWith('kuba');
    expect(screen.getByTestId('nearby-card-error')).toBeTruthy();
  });

  it('keeps "Not now" for when there is a connection', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    mockIsOffline = true;
    render(<NearbyCard />);
    fireEvent.press(screen.getByTestId('nearby-match-decline-kuba'));
    expect(mockDismiss).not.toHaveBeenCalled();
  });
});

describe('the line', () => {
  it('counts the friends picked, and turns it off with one tap', () => {
    render(<NearbyHomeLine />);
    expect(
      screen.getByText('nearbyFriends.homeLine.status:{"count":4}'),
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('nearby-home-line-turn-off'));
    expect(Nearby.turnOffNearby).toHaveBeenCalledTimes(1);
  });

  it('looks up no permission for somebody who takes no part', () => {
    mockTakesPart = false;
    render(<NearbyHomeLine />);
    expect(useLocationAccess).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    [
      'nothing takes part',
      () => {
        mockTakesPart = false;
      },
    ],
    [
      'the permission is gone',
      () => {
        mockAccess = 'none';
      },
    ],
    [
      'only the approximate location is given',
      () => {
        mockAccess = 'approximate';
      },
    ],
    [
      'the permission is not known yet',
      () => {
        mockAccess = undefined;
      },
    ],
    ['the position is too vague', () => setLocationProblem('rough')],
    ['there is no position', () => setLocationProblem('none')],
  ])('is not there while %s, because nothing is sent', (_name, arrange) => {
    act(arrange);
    render(<NearbyHomeLine />);
    expect(screen.queryByTestId('nearby-home-line')).toBeNull();
  });
});

describe('the banner', () => {
  const banner = () => screen.queryByTestId('nearby-banner');

  it('names the friend over another screen, and opens theirs', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    render(<NearbyBanner />);
    expect(banner()).toHaveTextContent(/title:{"displayName":"Kuba"}/);
    fireEvent.press(screen.getByTestId('nearby-banner'));
    expect(mockNavigate).toHaveBeenCalledWith('nearby/kuba');
    expect(banner()).toBeNull();
  });

  it('never shows twice for one match', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    const {rerender, unmount} = render(<NearbyBanner />);
    act(hideNotices);
    // The next ping brings the same match again.
    mockWaiting = [{...mockWaiting[0], match: {...mockWaiting[0].match}}];
    rerender(<NearbyBanner />);
    expect(banner()).toBeNull();
    unmount();
    render(<NearbyBanner />);
    expect(banner()).toBeNull();
  });

  it.each([
    ['Home, which has the card', '/home'],
    ['Home at the bare address of the web app', '/'],
    ["that friend's screen", '/nearby/kuba?from=home'],
  ])('stays away on %s, for good', (_name, route) => {
    mockRoute = route;
    mockWaiting = [waiting('kuba', 'Kuba')];
    const {rerender} = render(<NearbyBanner />);
    expect(banner()).toBeNull();
    mockRoute = '/profile/kuba';
    rerender(<NearbyBanner />);
    expect(banner()).toBeNull();
  });

  it('speaks up again when the friend asks to join', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    const {rerender} = render(<NearbyBanner />);
    act(hideNotices);
    const [{match}] = mockWaiting;
    mockWaiting = [
      {...mockWaiting[0], match: {...match, asked_by_friend: true}},
    ];
    rerender(<NearbyBanner />);
    expect(banner()).toHaveTextContent(
      'Kuba / nearbyFriends.match.wantsToJoin',
    );
  });

  it('goes with the match', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    const {rerender} = render(<NearbyBanner />);
    expect(banner()).toBeTruthy();
    mockWaiting = [];
    rerender(<NearbyBanner />);
    expect(banner()).toBeNull();
  });

  it('does not come back with a match that an invite stood in for', () => {
    const kuba = waiting('kuba', 'Kuba');
    mockWaiting = [kuba];
    const {rerender} = render(<NearbyBanner />);
    expect(banner()).toBeTruthy();
    // The invite comes while the banner is up, and is taken back.
    mockWaiting = [];
    rerender(<NearbyBanner />);
    mockWaiting = [kuba];
    rerender(<NearbyBanner />);
    expect(banner()).toBeNull();
  });

  it('goes on with the others when one of several is answered', () => {
    const kuba = waiting('kuba', 'Kuba');
    const eva = waiting('eva', 'Eva');
    mockWaiting = [kuba, eva];
    const {rerender} = render(<NearbyBanner />);
    mockWaiting = [eva];
    rerender(<NearbyBanner />);
    expect(banner()).toHaveTextContent(/title:{"displayName":"Eva"}/);
    mockWaiting = [kuba, eva];
    rerender(<NearbyBanner />);
    expect(banner()).toHaveTextContent(/title:{"displayName":"Eva"}/);
  });

  it('counts several at once, and opens Home', () => {
    mockWaiting = [waiting('kuba', 'Kuba'), waiting('eva')];
    render(<NearbyBanner />);
    expect(banner()).toHaveTextContent(/count:{"count":2} \/ Kuba, /);
    fireEvent.press(screen.getByTestId('nearby-banner'));
    expect(mockNavigate).toHaveBeenCalledWith('home');
  });

  it('goes when the friendship or the session ends', () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    const {rerender} = render(<NearbyBanner />);
    expect(banner()).toBeTruthy();
    const [{match}] = mockWaiting;
    mockWaiting = [
      {friendID: 'kuba', match: {...match, ended: true}, isFriend: false},
    ];
    rerender(<NearbyBanner />);
    expect(banner()).toBeNull();
  });

  it('says nothing of a session that is over', () => {
    mockWaiting = [waiting('kuba', 'Kuba', {ended: true})];
    render(<NearbyBanner />);
    expect(banner()).toBeNull();
  });
});

describe('the rows behind the bell', () => {
  it('has one per friend, by what they say', () => {
    mockWaiting = [
      waiting('kuba', 'Kuba'),
      waiting('eva', 'Eva', {asked_by_friend: true}),
      waiting('jan', undefined, {ended: true}),
      waiting('tom', undefined, {ended: true, asked_by_friend: true}),
    ];
    const {result} = renderHook(() => useWaitingNearbyFriends());
    expect(result.current).toMatchObject([
      {
        type: 'friend_nearby',
        key: 'friend_nearby:kuba',
        actorID: 'kuba',
        route: 'nearby/kuba',
        needsNetwork: true,
      },
      {
        type: 'friend_nearby_ask',
        key: 'friend_nearby_ask:eva',
        actorID: 'eva',
        text: 'nearbyFriends.match.listTextAsked',
      },
      {
        actorID: 'jan',
        text: 'nearbyFriends.match.listText. nearbyFriends.match.ended',
      },
      {
        actorID: 'tom',
        text: 'nearbyFriends.match.listText. nearbyFriends.match.ended',
      },
    ]);
    result.current[1].accept.onPress();
    expect(mockNavigate).toHaveBeenCalledWith('nearby/eva');
  });

  it('names nobody to look up once they are no friend and unknown', () => {
    const gone = {isFriend: false};
    mockWaiting = [
      {...waiting('kuba', undefined, {ended: true}), ...gone},
      {...waiting('eva', 'Eva', {ended: true}), ...gone},
      waiting('jan'),
    ];
    const {result} = renderHook(() => useWaitingNearbyFriends());
    expect(result.current.map(({key, actorID}) => [key, actorID])).toEqual([
      ['friend_nearby:kuba', undefined],
      ['friend_nearby:eva', 'eva'],
      ['friend_nearby:jan', 'jan'],
    ]);
  });

  it('declines with "Not now", and says when that failed', async () => {
    mockWaiting = [waiting('kuba', 'Kuba')];
    mockDismiss.mockRejectedValueOnce(new Error('refused'));
    const {result} = renderHook(() => useWaitingNearbyFriends());
    await act(async () => {
      result.current[0].decline.onPress();
      await Promise.resolve();
    });
    expect(mockDismiss).toHaveBeenCalledWith('kuba');
    expect(Object.values(result.current[0].errors ?? {})).toHaveLength(1);
    act(() => result.current[0].onDismissErrors?.());
    expect(result.current[0].errors).toBeUndefined();
  });
});
