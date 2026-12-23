/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, render} from '@testing-library/react-native';
import React, {StrictMode} from 'react';
import NearbyManager from '@components/Nearby/NearbyManager';
import type * as MatchesStoreModule from '@libs/Nearby/matchesStore';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import * as Nearby from '@userActions/Nearby';
import type {NearbyMatches, UserData} from '@src/types/onyx';

type Standing = {
  isOn: boolean;
  liveSessionID: string | undefined;
  takesPart: boolean;
  isTurnOffOwed?: boolean;
};

let mockStanding: Standing;
let mockIsVisible = true;
let mockIsOffline = false;
let mockUserData: Partial<UserData> = {};

jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => mockStanding,
}));
jest.mock('@hooks/useIsAppVisible', () => ({
  __esModule: true,
  default: () => mockIsVisible,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
const mockStop = jest.fn();
jest.mock('@userActions/Nearby', () => ({
  forgetNearby: jest.fn(),
  readNearbyMatches: jest.fn(),
  // Its part on this phone. The request is tested with the actions.
  replaceMatchWithInvite: jest.fn((friendID: string) => {
    jest
      .requireActual<typeof MatchesStoreModule>('@libs/Nearby/matchesStore')
      .answerMatch(friendID);
  }),
  sendOwedTurnOffs: jest.fn(),
  startSendingPings: jest.fn(() => mockStop),
}));

const mockStart = jest.mocked(Nearby.startSendingPings);
const mockRead = jest.mocked(Nearby.readNearbyMatches);
const mockForget = jest.mocked(Nearby.forgetNearby);
const mockReplace = jest.mocked(Nearby.replaceMatchWithInvite);

const running = () => mockStart.mock.calls.length - mockStop.mock.calls.length;

beforeEach(() => {
  jest.clearAllMocks();
  mockStanding = {isOn: true, liveSessionID: 'session-1', takesPart: true};
  mockIsVisible = true;
  mockIsOffline = false;
  mockUserData = {};
  MatchesStore.clearMatches();
});

it('reads the matches and sends squares while everything holds', () => {
  render(<NearbyManager />);
  expect(mockRead).toHaveBeenCalledTimes(1);
  expect(mockStart).toHaveBeenCalledTimes(1);
  expect(mockStart).toHaveBeenCalledWith('session-1');
});

it.each<[string, () => void]>([
  ['it is off', () => Object.assign(mockStanding, {isOn: false})],
  [
    'there is no session',
    () => Object.assign(mockStanding, {liveSessionID: undefined}),
  ],
  [
    'the app is not on screen',
    () => {
      mockIsVisible = false;
    },
  ],
  [
    'there is no connection',
    () => {
      mockIsOffline = true;
    },
  ],
])('does nothing while %s', (_name, arrange) => {
  arrange();
  render(<NearbyManager />);
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockRead).not.toHaveBeenCalled();
});

it('still reads the matches in a session that takes no part', () => {
  mockStanding.takesPart = false;
  render(<NearbyManager />);
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockRead).toHaveBeenCalledTimes(1);
});

it('stops when the app leaves the screen, and goes on when it is back', () => {
  const {rerender} = render(<NearbyManager />);
  mockIsVisible = false;
  rerender(<NearbyManager />);
  expect(running()).toBe(0);
  // The matches are still true for when the user comes back.
  expect(mockForget).not.toHaveBeenCalled();
  mockIsVisible = true;
  rerender(<NearbyManager />);
  expect(running()).toBe(1);
  expect(mockRead).toHaveBeenCalledTimes(2);
});

it('forgets everything when the session changes, after joining another', () => {
  const {rerender} = render(<NearbyManager />);
  mockStanding = {...mockStanding, liveSessionID: 'session-2'};
  rerender(<NearbyManager />);
  expect(mockForget).toHaveBeenCalledTimes(1);
  expect(running()).toBe(1);
  expect(mockStart).toHaveBeenLastCalledWith('session-2');
});

it.each<[string, Partial<Standing>]>([
  ['the session ends', {liveSessionID: undefined, takesPart: false}],
  ['it is turned off', {isOn: false, takesPart: false}],
])('forgets everything when %s', (_name, change) => {
  const {rerender} = render(<NearbyManager />);
  mockStanding = {...mockStanding, ...change};
  rerender(<NearbyManager />);
  expect(mockForget).toHaveBeenCalledTimes(1);
  expect(running()).toBe(0);
});

it('stops and forgets on sign-out, which unmounts it', () => {
  const {unmount} = render(<NearbyManager />);
  unmount();
  expect(running()).toBe(0);
  expect(mockForget).toHaveBeenCalledTimes(1);
});

it('runs once under StrictMode', () => {
  render(
    <StrictMode>
      <NearbyManager />
    </StrictMode>,
  );
  expect(running()).toBe(1);
});

it('sends what is owed off, without a session and with the feature off', () => {
  mockStanding = {
    isOn: false,
    liveSessionID: undefined,
    takesPart: false,
    isTurnOffOwed: true,
  };
  render(<NearbyManager />);
  expect(Nearby.sendOwedTurnOffs).toHaveBeenCalledTimes(1);
});

describe('a friend who sends an invite', () => {
  const now = Date.now();
  const answer: NearbyMatches = {
    kuba: {at: now, expires_at: now + 60_000, action: 'invite'},
    eva: {at: now, expires_at: now + 60_000, action: 'invite'},
  };
  const inviteFromKuba: Partial<UserData> = {
    session_invites: {
      theirs: {session_id: 'theirs', invited_by: 'kuba', invited_at: now},
    },
  };
  const shown = () => Object.keys(MatchesStore.getMatches());

  it('loses their match for good, on the server too', () => {
    MatchesStore.setMatches(answer);
    const {rerender} = render(<NearbyManager />);
    expect(shown()).toEqual(['kuba', 'eva']);
    mockUserData = inviteFromKuba;
    rerender(<NearbyManager />);
    expect(shown()).toEqual(['eva']);
    expect(mockReplace.mock.calls).toEqual([['kuba']]);

    // Declined, and the next ping's answer still lists the match.
    mockUserData = {};
    rerender(<NearbyManager />);
    act(() => MatchesStore.setMatches(answer));
    expect(shown()).toEqual(['eva']);
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('loses one that is found while the invite waits', () => {
    mockUserData = inviteFromKuba;
    render(<NearbyManager />);
    expect(mockReplace).not.toHaveBeenCalled();
    act(() => MatchesStore.setMatches(answer));
    expect(mockReplace.mock.calls).toEqual([['kuba']]);
    expect(shown()).toEqual(['eva']);
  });
});
