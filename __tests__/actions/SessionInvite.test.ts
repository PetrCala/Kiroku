/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- this test mocks the API and Onyx modules the action under test calls */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import declineSessionInvite from '@userActions/SessionInvite';
import ONYXKEYS from '@src/ONYXKEYS';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  read: jest.fn(),
}));

// What the nearby actions need besides.
jest.mock('@libs/Network/SequentialQueue', () => ({}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone'),
}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/PersistedRequests', () => ({}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedOnyxUpdate = jest.mocked(Onyx.update);

const INVITE: PendingSessionInvite = {
  sessionId: 'session-1',
  session_id: 'session-1',
  invited_by: 'host-1',
  invited_at: 1_000,
  name: 'U Fleků',
};

/** The card's record of the invite, as the rollback writes it back. */
const RECORD = {
  session_id: 'session-1',
  invited_by: 'host-1',
  invited_at: 1_000,
  name: 'U Fleků',
};

function inviteUpdate(value: unknown) {
  return [
    {
      onyxMethod: 'merge',
      key: ONYXKEYS.USER_DATA_LIST,
      value: {'user-1': {session_invites: {'session-1': value}}},
    },
  ];
}

beforeEach(() => {
  jest.clearAllMocks();
  MatchesStore.clearMatches();
});

describe('declineSessionInvite', () => {
  it('removes the invite at once and sends the decline', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      sessionId: 'session-1',
    });
    await declineSessionInvite(INVITE);

    expect(mockedOnyxUpdate).toHaveBeenCalledTimes(1);
    expect(mockedOnyxUpdate).toHaveBeenCalledWith(inviteUpdate(null));
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE,
      {sessionId: 'session-1', accept: false},
    );
    // The removal goes out before the request does.
    expect(mockedOnyxUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      mockedRequest.mock.invocationCallOrder[0],
    );
  });

  it('posts to the respond route of that session', () => {
    expect(
      getKirokuRoute(
        SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE,
      )?.toPath?.({sessionId: 'session-1'}),
    ).toBe('/v1/shared-sessions/session-1/invite/respond');
  });

  it('puts the invite back and passes the error on when the decline fails', async () => {
    const failure = new HttpsError({message: 'Server error', status: '500'});
    mockedRequest.mockRejectedValueOnce(failure);

    await expect(declineSessionInvite(INVITE)).rejects.toBe(failure);
    expect(mockedOnyxUpdate).toHaveBeenNthCalledWith(1, inviteUpdate(null));
    expect(mockedOnyxUpdate).toHaveBeenNthCalledWith(2, inviteUpdate(RECORD));
  });

  it('puts the invite back when the request never got through', async () => {
    mockedRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(declineSessionInvite(INVITE)).rejects.toThrow();
    expect(mockedOnyxUpdate).toHaveBeenLastCalledWith(inviteUpdate(RECORD));
  });

  it('keeps the invite gone when there was nothing left to decline (404)', async () => {
    mockedRequest.mockRejectedValueOnce(
      new HttpsError({message: 'No pending invite', status: '404'}),
    );

    await expect(declineSessionInvite(INVITE)).resolves.toBeUndefined();
    expect(mockedOnyxUpdate).toHaveBeenCalledTimes(1);
    expect(mockedOnyxUpdate).toHaveBeenCalledWith(inviteUpdate(null));
  });
});

describe('the nearby match with the friend who invited', () => {
  const {DISMISS_NEARBY_MATCH, RESPOND_SHARED_SESSION_INVITE} =
    SIDE_EFFECT_REQUEST_COMMANDS;
  const match = {
    at: 1,
    expires_at: Date.now() + 60 * 60 * 1000,
    action: 'invite' as const,
  };
  const shown = () => Object.keys(MatchesStore.getMatches());
  const sentCommands = () =>
    mockedRequest.mock.calls.map(([command]) => command);
  const settle = () =>
    new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });

  beforeEach(() => {
    MatchesStore.setMatches({'host-1': match, eva: match});
  });

  it('is finished with a no, before the invite is gone', async () => {
    let shownWithoutInvite: string[] | undefined;
    mockedOnyxUpdate.mockImplementationOnce(() => {
      shownWithoutInvite = shown();
      return Promise.resolve();
    });
    mockedRequest.mockResolvedValue({jsonCode: 200});
    await declineSessionInvite(INVITE);
    await settle();
    expect(shownWithoutInvite).toEqual(['eva']);
    expect(shown()).toEqual(['eva']);
    expect(sentCommands()).toEqual([
      RESPOND_SHARED_SESSION_INVITE,
      DISMISS_NEARBY_MATCH,
    ]);
    expect(mockedRequest).toHaveBeenLastCalledWith(DISMISS_NEARBY_MATCH, {
      deviceId: 'phone',
      friendId: 'host-1',
    });
  });

  it('is finished as well when the invite was already gone (404)', async () => {
    mockedRequest.mockRejectedValueOnce(
      new HttpsError({message: 'No pending invite', status: '404'}),
    );
    await declineSessionInvite(INVITE);
    await settle();
    expect(shown()).toEqual(['eva']);
    expect(sentCommands()).toContain(DISMISS_NEARBY_MATCH);
  });

  it('waits behind the invite again when the decline fails', async () => {
    let shownWithInviteBack: string[] | undefined;
    mockedOnyxUpdate
      .mockImplementationOnce(() => Promise.resolve())
      .mockImplementationOnce(() => {
        shownWithInviteBack = shown();
        return Promise.resolve();
      });
    mockedRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(declineSessionInvite(INVITE)).rejects.toThrow();
    await settle();
    // The invite first, or the card would show for a moment.
    expect(shownWithInviteBack).toEqual(['eva']);
    expect(shown().sort()).toEqual(['eva', 'host-1']);
    expect(sentCommands()).toEqual([RESPOND_SHARED_SESSION_INVITE]);
  });
});
