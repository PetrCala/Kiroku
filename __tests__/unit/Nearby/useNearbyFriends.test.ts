/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useNearbyMatches, {
  useWaitingNearbyMatches,
} from '@hooks/useNearbyMatches';
import useWaitingNearbyFriends from '@hooks/useWaitingNotifications/useWaitingNearbyFriends';
import {loadDeviceHash} from '@libs/Nearby/deviceHash';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  NearbyMatch,
  Preferences,
  UserData,
} from '@src/types/onyx';

const NOW = 1_790_000_000_000;
const HOUR = 60 * 60 * 1000;

let mockOnyx: Record<string, unknown> = {};
let mockPreferences: Partial<Preferences> = {};
let mockUserData: Partial<UserData> = {};
let mockIsEnabled = true;
let mockOwedStatus = 'loaded';
let mockLoadingKey: string | undefined;
let mockDeviceHash: string | null | undefined = 'hash-of-phone';

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [
      mockOnyx[key],
      {status: key === mockLoadingKey ? 'loading' : mockOwedStatus},
    ],
  };
});
jest.mock('@libs/Nearby/deviceHash', () => ({
  getDeviceHash: () => mockDeviceHash,
  loadDeviceHash: jest.fn(),
  subscribeToDeviceHash: () => () => {},
}));
/** Every way to send something to the server. */
const mockSend = jest.fn();
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: () => mockSend() as unknown,
  read: () => mockSend() as unknown,
  write: () => mockSend() as unknown,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'petr'}}}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@hooks/useNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));

const setSession = (changes: Partial<DrinkingSession> | undefined) => {
  mockOnyx[ONYXKEYS.ONGOING_SESSION_DATA] = changes && {
    id: 'session-1',
    ongoing: true,
    start_time: NOW,
    ...changes,
  };
};
const match = (changes: Partial<NearbyMatch> = {}): NearbyMatch => ({
  at: NOW,
  expires_at: NOW + HOUR,
  action: 'invite',
  ...changes,
});

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
  mockIsEnabled = true;
  mockOwedStatus = 'loaded';
  mockLoadingKey = undefined;
  mockDeviceHash = 'hash-of-phone';
  jest.mocked(loadDeviceHash).mockClear();
  mockPreferences = {
    nearby_enabled: true,
    nearby_device: 'hash-of-phone',
    nearby_friends: {kuba: true, eva: true, former: true},
  };
  mockUserData = {friends: {kuba: true, eva: true, tom: true}};
  mockOnyx = {
    [ONYXKEYS.DEVICE_ID]: 'phone',
    [ONYXKEYS.USER_DATA_LIST]: {
      kuba: {profile: {display_name: ' Kuba ', photo_url: 'k.webp'}},
      eva: {profile: {display_name: ''}},
    },
  };
  setSession({});
  MatchesStore.clearMatches();
});

afterEach(() => {
  MatchesStore.clearMatches();
  jest.useRealTimers();
});

describe('useNearbyFriends', () => {
  it('takes part with everything in place', () => {
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toEqual({
      isAvailable: true,
      isReady: true,
      isOn: true,
      isOnElsewhere: false,
      friendIDs: ['kuba', 'eva', 'tom'],
      pickedFriendIDs: ['kuba', 'eva'],
      liveSessionID: 'session-1',
      takesPart: true,
      isTurnOffOwed: false,
    });
  });

  it('counts what is owed off as off, whatever the server says', () => {
    mockOnyx[ONYXKEYS.NEARBY_OWED_TURN_OFFS] = {petr: {everything: true}};
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({
      isOn: false,
      takesPart: false,
      isTurnOffOwed: true,
    });
  });

  it('counts a friend owed off as not picked', () => {
    mockOnyx[ONYXKEYS.NEARBY_OWED_TURN_OFFS] = {
      petr: {friends: {kuba: true}},
    };
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({
      isOn: true,
      pickedFriendIDs: ['eva'],
      isTurnOffOwed: true,
    });
  });

  it('does not mind what another user of this phone owes', () => {
    mockOnyx[ONYXKEYS.NEARBY_OWED_TURN_OFFS] = {eva: {everything: true}};
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({isOn: true, isTurnOffOwed: false});
  });

  it('is off until it is known what is owed', () => {
    mockOwedStatus = 'loading';
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({isReady: false, isOn: false});
  });

  it('is off, here and elsewhere, until it is known which device this is', () => {
    mockDeviceHash = undefined;
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({
      isReady: false,
      isOn: false,
      isOnElsewhere: false,
      takesPart: false,
    });
    expect(loadDeviceHash).toHaveBeenCalled();
  });

  it('stays off, and does not wait, when that cannot be told', () => {
    mockDeviceHash = null;
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({
      isReady: true,
      isOn: false,
      isOnElsewhere: false,
    });
  });

  it.each<[string, () => void]>([
    [
      'with the feature off',
      () => {
        mockIsEnabled = false;
      },
    ],
    [
      'with the switch off',
      () => {
        mockPreferences.nearby_enabled = false;
      },
    ],
  ])('has nothing to work out %s', (_name, arrange) => {
    mockDeviceHash = undefined;
    arrange();
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current.isReady).toBe(true);
    expect(loadDeviceHash).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    [
      'with the feature off',
      () => {
        mockIsEnabled = false;
      },
    ],
    [
      'with the switch off',
      () => {
        mockPreferences.nearby_enabled = undefined;
      },
    ],
    [
      'on another device',
      () => {
        mockDeviceHash = 'hash-of-tablet';
      },
    ],
    [
      'with nobody picked',
      () => {
        mockPreferences.nearby_friends = {former: true};
      },
    ],
    ['without a session', () => setSession(undefined)],
    ['in a private session', () => setSession({visibility: 'private'})],
    [
      'in a session forgotten for hours',
      () => setSession({start_time: NOW - 3 * HOUR}),
    ],
    [
      'in a session the server refused to start',
      () => {
        mockOnyx[ONYXKEYS.REFUSED_LIVE_SESSION] = 'session-1';
      },
    ],
    [
      'before it is known whether the server refused the session',
      () => {
        mockLoadingKey = ONYXKEYS.REFUSED_LIVE_SESSION;
      },
    ],
  ])('does not take part %s', (_name, arrange) => {
    arrange();
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current.takesPart).toBe(false);
  });

  it('takes part in the session after a refused one', () => {
    mockOnyx[ONYXKEYS.REFUSED_LIVE_SESSION] = 'session-0';
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current.takesPart).toBe(true);
  });

  it('stops by itself three hours after the last drink', () => {
    const {result} = renderHook(() => useNearbyFriends());
    act(() => {
      jest.advanceTimersByTime(3 * HOUR - 1);
    });
    expect(result.current.takesPart).toBe(true);
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.takesPart).toBe(false);
  });

  it('says when it is on for another device', () => {
    mockDeviceHash = 'hash-of-tablet';
    const {result} = renderHook(() => useNearbyFriends());
    expect(result.current).toMatchObject({isOn: false, isOnElsewhere: true});
  });
});

describe('useNearbyMatches', () => {
  it('lists the matches, newest first, with who they are', () => {
    MatchesStore.setMatches({kuba: match(), eva: match({at: NOW + 1})});
    const {result} = renderHook(() => useNearbyMatches());
    expect(result.current).toEqual([
      {friendID: 'eva', match: match({at: NOW + 1}), isFriend: true},
      {
        friendID: 'kuba',
        match: match(),
        isFriend: true,
        displayName: 'Kuba',
        photoUrl: 'k.webp',
      },
    ]);
  });

  it('lets one go the moment it expires, with the screen open', () => {
    MatchesStore.setMatches({kuba: match()});
    const {result} = renderHook(() => useNearbyMatches());
    expect(result.current).toHaveLength(1);
    act(() => {
      jest.advanceTimersByTime(HOUR);
    });
    expect(result.current).toHaveLength(0);
  });

  it.each<[string, () => void]>([
    ['without a session', () => setSession(undefined)],
    [
      'once it is off here',
      () => {
        mockPreferences.nearby_enabled = undefined;
      },
    ],
    [
      'before the user own data is here',
      () => {
        mockUserData = {};
      },
    ],
    [
      'of somebody the user has blocked',
      () => {
        mockUserData = {friends: {eva: true}, blocked: {kuba: true}};
      },
    ],
    [
      'of a friend whose session invite is waiting',
      () => {
        mockUserData.session_invites = {
          theirs: {session_id: 'theirs', invited_by: 'kuba', invited_at: NOW},
        };
      },
    ],
  ])('shows none %s', (_name, arrange) => {
    MatchesStore.setMatches({kuba: match()});
    arrange();
    const {result} = renderHook(() => useNearbyMatches());
    expect(result.current).toEqual([]);
  });

  it('keeps the card of somebody who ended the friendship, as over', () => {
    const found = match({asked_by_friend: true});
    MatchesStore.setMatches({kuba: found, eva: match()});
    // Theirs is the only side that changes: the pick goes along with it.
    mockUserData = {friends: {eva: true}};
    mockPreferences.nearby_friends = {eva: true};
    mockOnyx[ONYXKEYS.USER_DATA_LIST] = {};
    const {result, rerender} = renderHook(() => useNearbyMatches());
    expect(result.current).toContainEqual({
      friendID: 'kuba',
      match: {...found, ended: true},
      isFriend: false,
      displayName: undefined,
      photoUrl: undefined,
    });
    const before = result.current.map(nearby => nearby.match);
    rerender({});
    const after = result.current.map(nearby => nearby.match);
    // The same objects: the screen compares them while it renders.
    after.forEach((shown, index) => expect(shown).toBe(before[index]));
    // And gone after its hour, like any other.
    act(() => {
      jest.advanceTimersByTime(HOUR);
    });
    expect(result.current).toEqual([]);
  });

  it('keeps that card when they were the only friend picked', () => {
    MatchesStore.setMatches({kuba: match()});
    mockUserData = {friends: {}};
    mockPreferences.nearby_friends = undefined;
    const {result} = renderHook(() => useNearbyMatches());
    expect(result.current).toMatchObject([
      {friendID: 'kuba', isFriend: false, match: {ended: true}},
    ]);
  });

  it('keeps the card of a friend who left and came back, as over', () => {
    // They ended the friendship, which took the pick along, and used an old
    // invite link. The user has done nothing.
    const found = match({ended: true});
    MatchesStore.setMatches({kuba: found});
    mockPreferences.nearby_friends = {eva: true};
    const {result} = renderHook(() => useNearbyMatches());
    expect(result.current).toMatchObject([
      {friendID: 'kuba', isFriend: true, match: {ended: true}},
    ]);
  });

  it('brings the card back when the friend takes their invite back', () => {
    MatchesStore.setMatches({kuba: match()});
    const {result, rerender} = renderHook(() => useNearbyMatches());
    mockUserData = {
      ...mockUserData,
      session_invites: {
        theirs: {session_id: 'theirs', invited_by: 'kuba', invited_at: NOW},
      },
    };
    rerender({});
    expect(result.current).toEqual([]);

    mockUserData = {friends: mockUserData.friends};
    rerender({});
    expect(result.current).toMatchObject([{friendID: 'kuba', match: match()}]);
    // For the rest of its hour, and no longer.
    act(() => {
      jest.advanceTimersByTime(HOUR);
    });
    expect(result.current).toEqual([]);
  });

  it('counts an ask as answered', () => {
    MatchesStore.setMatches({
      kuba: match({action: 'ask', asked_by_me: true}),
    });
    expect(renderHook(() => useNearbyMatches()).result.current).toHaveLength(1);
    expect(
      renderHook(() => useWaitingNearbyMatches()).result.current,
    ).toHaveLength(0);
  });
});

// The bell runs this on Home for as long as the app is open.
it('only reads what is there for the bell: no profile, no square, no matches', () => {
  // Nobody here has a profile, and one is no longer a friend.
  mockOnyx[ONYXKEYS.USER_DATA_LIST] = {};
  MatchesStore.setMatches({
    kuba: match(),
    eva: match({at: NOW - 1}),
    gone: match({at: NOW - 2, ended: true}),
  });
  const {result} = renderHook(() => useWaitingNearbyFriends());
  expect(result.current.map(({actorID}) => actorID)).toEqual([
    'kuba',
    'eva',
    undefined,
  ]);
  act(() => {
    jest.advanceTimersByTime(HOUR / 2);
  });
  expect(result.current).toHaveLength(3);
  expect(mockSend).not.toHaveBeenCalled();
});
