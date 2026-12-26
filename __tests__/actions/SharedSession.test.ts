/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API module the action under test calls */
import * as API from '@libs/API';
import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as FeatureFlags from '@libs/FeatureFlags';
import * as SharedSession from '@userActions/SharedSession';
import CONST from '@src/CONST';

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  read: jest.fn(),
}));

// The modules under test connect to Onyx at import, and Onyx flushes its
// batched updates on a timer through React Native's renderer. In this node
// environment that timer can fire after the suite is torn down and crash the
// whole Jest process (fatal under --runInBand). Run batches synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// Log writes to the console on a timer, after the last test has finished.
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    alert: jest.fn(),
    hmmm: jest.fn(),
  },
}));

jest.mock('@libs/FeatureFlags', () => ({
  __esModule: true,
  isEnabled: jest.fn(() => false),
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedRead = jest.mocked(API.read);
const mockedIsEnabled = jest.mocked(FeatureFlags.isEnabled);

const CODE = 'K7QX2M';
const SESSION_ID = 'session-1';

function httpsError(status: number) {
  return new HttpsError({message: 'Nope', status: String(status)});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedIsEnabled.mockReturnValue(false);
});

describe('getSharedSessionErrorKind', () => {
  it.each([
    [404, 'not_found'],
    [403, 'unable'],
    [409, 'conflict'],
    [428, 'needs_friendship'],
    [429, 'rate_limited'],
    [500, 'unknown'],
    [502, 'unknown'],
    [400, 'unknown'],
    [460, 'permission'],
    [422, 'unprocessable'],
  ])('maps status %s to %s', (status, kind) => {
    expect(SharedSession.getSharedSessionErrorKind(httpsError(status))).toBe(
      kind,
    );
  });

  it('reads a request that never got an answer as offline', () => {
    expect(
      SharedSession.getSharedSessionErrorKind(
        new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH}),
      ),
    ).toBe('offline');
    expect(
      SharedSession.getSharedSessionErrorKind(
        new HttpsError({
          message: CONST.ERROR.FAILED_TO_FETCH,
          title: 'Firebase ID token refresh timed out',
        }),
      ),
    ).toBe('offline');
    expect(
      SharedSession.getSharedSessionErrorKind(
        new Error(CONST.ERROR.NETWORK_REQUEST_FAILED),
      ),
    ).toBe('offline');
  });

  it('says unknown for anything it does not recognize', () => {
    expect(SharedSession.getSharedSessionErrorKind(new Error('boom'))).toBe(
      'unknown',
    );
    expect(SharedSession.getSharedSessionErrorKind(undefined)).toBe('unknown');
    expect(SharedSession.getSharedSessionErrorKind('404')).toBe('unknown');
  });
});

describe('getCurrentSharedSessionId', () => {
  function conflict(data?: Record<string, unknown>): HttpsError {
    return new HttpsError({message: 'Conflict', status: '409', data});
  }

  it('sets apart the 409 the user can answer, and names the session', () => {
    const error = conflict({
      code: 'leave_current_required',
      current_session_id: '-Ncurrent',
    });
    expect(SharedSession.getSharedSessionErrorKind(error)).toBe(
      'leave_current_required',
    );
    expect(SharedSession.getCurrentSharedSessionId(error)).toBe('-Ncurrent');
  });

  it('sets apart a session that is joined with others', () => {
    const error = conflict({
      code: 'leave_joined_required',
      current_joined_id: '-Njoined',
    });
    expect(SharedSession.getSharedSessionErrorKind(error)).toBe(
      'leave_joined_required',
    );
    expect(SharedSession.getCurrentSharedSessionId(error)).toBeUndefined();
  });

  it('names nothing for any other failure', () => {
    expect(
      SharedSession.getSharedSessionErrorKind(
        conflict({code: 'session_full', current_session_id: '-Ncurrent'}),
      ),
    ).toBe('conflict');
    [
      conflict({code: 'session_full', current_session_id: '-Ncurrent'}),
      conflict({code: 'leave_current_required'}),
      conflict(),
      new Error('boom'),
      undefined,
    ].forEach(error =>
      expect(SharedSession.getCurrentSharedSessionId(error)).toBeUndefined(),
    );
  });
});

describe('getSharedSessionPreview', () => {
  it('returns the sessionPreview sidecar', async () => {
    const sessionPreview = {
      start_time: 1_800_000_000_000,
      member_count: 3,
      host: {userID: 'host', profile: {display_name: 'Petr', photo_url: ''}},
    };
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      sessionPreview,
    });
    await expect(SharedSession.getSharedSessionPreview(CODE)).resolves.toEqual(
      sessionPreview,
    );
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
      {code: CODE},
    );
  });

  it('throws when the sidecar is missing', async () => {
    mockedRequest.mockResolvedValueOnce({jsonCode: 200, onyxData: []});
    await expect(SharedSession.getSharedSessionPreview(CODE)).rejects.toThrow();
  });

  it('passes a failed request through for getSharedSessionErrorKind', async () => {
    const notFound = httpsError(404);
    mockedRequest.mockRejectedValueOnce(notFound);
    await expect(SharedSession.getSharedSessionPreview(CODE)).rejects.toBe(
      notFound,
    );
  });
});

describe('joinSharedSession', () => {
  it('sends the code and the options, and resolves with the session id', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      sessionId: SESSION_ID,
    });
    await expect(
      SharedSession.joinSharedSession(CODE, {
        confirmFriendship: true,
        ownSession: {sessionId: 'mine', mode: 'move'},
      }),
    ).resolves.toBe(SESSION_ID);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION,
      {
        code: CODE,
        confirmFriendship: true,
        ownSession: {sessionId: 'mine', mode: 'move'},
      },
    );
  });

  it('sends only the code by default', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      sessionId: SESSION_ID,
    });
    await SharedSession.joinSharedSession(CODE);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION,
      {code: CODE},
    );
  });

  it('throws when the answer has no session id', async () => {
    mockedRequest.mockResolvedValueOnce({jsonCode: 200, onyxData: []});
    await expect(SharedSession.joinSharedSession(CODE)).rejects.toThrow();
  });

  it('lets the 428 through, so the screen can ask first', async () => {
    const needsFriendship = httpsError(428);
    mockedRequest.mockRejectedValueOnce(needsFriendship);
    await expect(SharedSession.joinSharedSession(CODE)).rejects.toBe(
      needsFriendship,
    );
  });
});

describe('openSharedSession', () => {
  it('reads the whole session while shared sessions are on', () => {
    mockedIsEnabled.mockReturnValue(true);
    SharedSession.openSharedSession(SESSION_ID);
    expect(mockedRead).toHaveBeenCalledWith(READ_COMMANDS.OPEN_SHARED_SESSION, {
      sessionId: SESSION_ID,
    });
  });

  it('calls no route while they are off', () => {
    SharedSession.openSharedSession(SESSION_ID);
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it('calls no route while the flag is on but ops are off', () => {
    mockedIsEnabled.mockImplementation(flag => flag === 'SHARED_SESSIONS');
    SharedSession.openSharedSession(SESSION_ID);
    expect(mockedRead).not.toHaveBeenCalled();
  });
});

describe('fetchSessionJoinCode / resetSessionJoinCode', () => {
  it('fetches the code and resolves with the sidecar', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      joinCode: CODE,
    });
    await expect(SharedSession.fetchSessionJoinCode(SESSION_ID)).resolves.toBe(
      CODE,
    );
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE,
      {sessionId: SESSION_ID},
    );
  });

  it('names the session to leave when sharing one means leaving another', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      joinCode: CODE,
    });
    await SharedSession.fetchSessionJoinCode(SESSION_ID, {
      leaveSessionId: '-Ncurrent',
    });
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE,
      {sessionId: SESSION_ID, leaveSessionId: '-Ncurrent'},
    );
  });

  it('resets the code and resolves with the new one', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      joinCode: 'A2B3C4',
    });
    await expect(SharedSession.resetSessionJoinCode(SESSION_ID)).resolves.toBe(
      'A2B3C4',
    );
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE,
      {sessionId: SESSION_ID},
    );
  });

  it('throws when the answer has no code', async () => {
    mockedRequest.mockResolvedValue({jsonCode: 200, onyxData: []});
    await expect(
      SharedSession.fetchSessionJoinCode(SESSION_ID),
    ).rejects.toThrow();
    await expect(
      SharedSession.resetSessionJoinCode(SESSION_ID),
    ).rejects.toThrow();
  });
});

describe('inviteFriendsToSession', () => {
  it('sends each friend once and resolves with the outcomes', async () => {
    const invites = {a: 'invited', b: 'already_member', c: 'unable'} as const;
    mockedRequest.mockResolvedValueOnce({jsonCode: 200, onyxData: [], invites});
    await expect(
      SharedSession.inviteFriendsToSession(SESSION_ID, ['a', 'b', 'a', 'c']),
    ).resolves.toEqual(invites);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_SHARED_SESSION,
      {sessionId: SESSION_ID, userIds: ['a', 'b', 'c']},
    );
  });

  it('names the session to leave when there is one', async () => {
    mockedRequest.mockResolvedValueOnce({jsonCode: 200, onyxData: []});
    await SharedSession.inviteFriendsToSession(SESSION_ID, ['a'], {
      leaveSessionId: '-Ncurrent',
    });
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_SHARED_SESSION,
      {sessionId: SESSION_ID, userIds: ['a'], leaveSessionId: '-Ncurrent'},
    );
  });

  it('resolves with no outcomes when the answer has none', async () => {
    mockedRequest.mockResolvedValueOnce({jsonCode: 200, onyxData: []});
    await expect(
      SharedSession.inviteFriendsToSession(SESSION_ID, ['a']),
    ).resolves.toEqual({});
  });
});

describe('respondToSessionInvite', () => {
  it('sends the answer and the options, and resolves with the session id', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      sessionId: SESSION_ID,
    });
    await expect(
      SharedSession.respondToSessionInvite(SESSION_ID, {
        accept: true,
        confirmFriendship: true,
      }),
    ).resolves.toBe(SESSION_ID);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE,
      {sessionId: SESSION_ID, accept: true, confirmFriendship: true},
    );
  });

  it('declines with just the answer', async () => {
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      onyxData: [],
      sessionId: SESSION_ID,
    });
    await SharedSession.respondToSessionInvite(SESSION_ID, {accept: false});
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE,
      {sessionId: SESSION_ID, accept: false},
    );
  });
});

describe('shared session routes', () => {
  it('reads the whole session by id, encoded into the path', () => {
    const route = getKirokuRoute(READ_COMMANDS.OPEN_SHARED_SESSION);
    expect(route?.method).toBe('get');
    expect(route?.requiresAuth).toBeUndefined();
    expect(route?.toPath?.({sessionId: 'a/b'})).toBe(
      '/v1/shared-sessions/a%2Fb',
    );
  });

  it('serves the preview without auth and encodes the code into the path', () => {
    const route = getKirokuRoute(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
    );
    expect(route?.requiresAuth).toBe(false);
    expect(route?.method).toBe('get');
    expect(route?.toPath?.({code: 'a/b'})).toBe(
      '/v1/shared-sessions/join/a%2Fb',
    );
  });

  it('joins with a POST to the fixed join path', () => {
    const route = getKirokuRoute(
      SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION,
    );
    expect(route?.method).toBe('post');
    expect(route?.path).toBe('/v1/shared-sessions/join');
    expect(route?.toPath).toBeUndefined();
    expect(route?.requiresAuth).toBeUndefined();
  });

  it.each([
    [SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE, 'join-code'],
    [SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE, 'join-code/reset'],
    [SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_SHARED_SESSION, 'invite'],
    [
      SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE,
      'invite/respond',
    ],
  ] as const)(
    'posts %s to the session path, authenticated and encoded',
    (command, suffix) => {
      const route = getKirokuRoute(command);
      expect(route?.method).toBe('post');
      expect(route?.requiresAuth).toBeUndefined();
      expect(route?.toPath?.({sessionId: SESSION_ID})).toBe(
        `/v1/shared-sessions/${SESSION_ID}/${suffix}`,
      );
      expect(route?.toPath?.({sessionId: '../x'})).toBe(
        `/v1/shared-sessions/..%2Fx/${suffix}`,
      );
    },
  );
});
