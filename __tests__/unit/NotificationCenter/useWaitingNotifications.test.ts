/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import {useOnyx} from 'react-native-onyx';
import useWaitingNotifications from '@hooks/useWaitingNotifications';
import Navigation from '@libs/Navigation/Navigation';
import * as Friends from '@userActions/Friends';
import declineSessionInvite from '@userActions/SessionInvite';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';

let mockMe: Record<string, unknown> = {};
let mockIsSharedOn = true;

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: jest.fn(),
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockMe,
}));
// Friends nearby have their own tests, in unit/Nearby.
jest.mock('@hooks/useNearbyMatches', () => ({
  __esModule: true,
  default: () => [],
  useWaitingNearbyMatches: () => [],
}));
// Invites to join sessions have theirs, in unit/JoinedInviteRows.
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => undefined,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsSharedOn,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    preferredLocale: 'en',
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@userActions/Friends', () => ({
  __esModule: true,
  acceptFriendRequest: jest.fn(),
  deleteFriendRequest: jest.fn(),
  clearFriendActionError: jest.fn(),
}));
jest.mock('@userActions/SessionInvite', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockedDecline = jest.mocked(declineSessionInvite);

function setMetadata(metadata?: Record<string, unknown>) {
  jest
    .mocked(useOnyx)
    .mockImplementation(((key: string) => [
      key === ONYXKEYS.FRIENDS_METADATA ? metadata : undefined,
      {status: 'loaded'},
    ]) as unknown as typeof useOnyx);
}

const invite = (sessionId: string, invitedAt: number) => ({
  session_id: sessionId,
  invited_by: 'kuba',
  invited_at: invitedAt,
  name: 'Quiz',
});

const render = () => renderHook(() => useWaitingNotifications()).result;

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = {};
  mockIsSharedOn = true;
  setMetadata();
});

it('is empty when nobody asks for anything', () => {
  expect(render().current).toEqual([]);
});

it('has the invites first, under the keys the server gives their records', () => {
  mockMe = {
    friend_requests: {ann: 'received', bob: 'sent'},
    session_invites: {s1: invite('s1', 100)},
  };
  expect(render().current.map(({key, actorID}) => [key, actorID])).toEqual([
    ['session_invite:s1', 'kuba'],
    ['friend_request_received:ann', 'ann'],
  ]);
});

it('has no invites while shared sessions are off', () => {
  mockIsSharedOn = false;
  mockMe = {
    friend_requests: {ann: 'received'},
    session_invites: {s1: invite('s1', 100)},
  };
  expect(render().current.map(({key}) => key)).toEqual([
    'friend_request_received:ann',
  ]);
});

it('answers a friend request, and passes on how that is going', () => {
  mockMe = {friend_requests: {ann: 'received'}};
  setMetadata({ann: {pendingAction: 'update', errors: {'1': 'No'}}});
  const [request] = render().current;

  expect(request.route).toBe(ROUTES.PROFILE.getRoute('ann'));
  expect(request.pendingAction).toBe('update');
  expect(request.errors).toEqual({'1': 'No'});
  // It can wait in the queue, so it works offline.
  expect(request.needsNetwork).toBeFalsy();

  request.accept.onPress();
  expect(Friends.acceptFriendRequest).toHaveBeenCalledWith('ann');
  request.decline.onPress();
  expect(Friends.deleteFriendRequest).toHaveBeenCalledWith('ann');
  request.onDismissErrors?.();
  expect(Friends.clearFriendActionError).toHaveBeenCalledWith('ann', 'update');
});

it('opens an invite to join it, and needs the network only to decline', () => {
  mockMe = {session_invites: {s1: invite('s1', 100)}};
  const [first] = render().current;
  const route = ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute('s1');
  expect(first.route).toBe(route);
  expect(first.needsNetwork).toBe(true);
  expect(first.decline.needsNetwork).toBeUndefined();
  expect(first.accept.needsNetwork).toBe(false);
  first.accept.onPress();
  expect(Navigation.navigate).toHaveBeenCalledWith(route);
});

it('says so on the right invite when declining fails', async () => {
  mockMe = {session_invites: {s1: invite('s1', 200), s2: invite('s2', 100)}};
  mockedDecline.mockRejectedValueOnce(new Error('No'));
  const result = render();
  const find = (key: string) =>
    result.current.find(notification => notification.key === key);

  await act(async () => find('session_invite:s2')?.decline.onPress());
  expect(mockedDecline.mock.calls[0][0].sessionId).toBe('s2');
  expect(Object.keys(find('session_invite:s2')?.errors ?? {})).toHaveLength(1);
  expect(find('session_invite:s1')?.errors).toBeUndefined();

  act(() => find('session_invite:s2')?.onDismissErrors?.());
  expect(find('session_invite:s2')?.errors).toBeUndefined();
});
