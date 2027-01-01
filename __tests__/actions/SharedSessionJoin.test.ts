/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API that the actions under test call */

import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession} from '@src/types/onyx';
import Navigation from '@libs/Navigation/Navigation';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DrinkingSessionActions from '@userActions/DrinkingSession';
import {
  joinSharedSession,
  respondToSessionInvite,
} from '@userActions/SharedSession';
import {
  navigateToJoinedSession,
  OwnSessionStillSavingError,
} from '@userActions/SessionJoin';
import {
  getJoinErrorKind,
  joinAndOpenSharedSession,
} from '@userActions/SharedSessionJoin';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));
// The real error mapping is under test; the request layer behind it is not.
jest.mock('@libs/API', () => ({
  read: jest.fn(),
  write: jest.fn(),
  makeRequestWithSideEffects: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({
  ...jest.requireActual<Record<string, unknown>>('@userActions/SharedSession'),
  joinSharedSession: jest.fn(),
  respondToSessionInvite: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  sendPendingLiveSessionSave: jest.fn(() => false),
  hasPendingSessionWrite: jest.fn(() => false),
  adoptLiveSession: jest.fn(() => Promise.resolve()),
  clearLiveBufferOf: jest.fn(),
}));
jest.mock('@libs/Network/SequentialQueue', () => ({
  flush: jest.fn(),
  waitForIdle: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone'),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(() => ({currentUser: {uid: 'uid-me'}})),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), resetToHome: jest.fn()},
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), hmmm: jest.fn()},
}));

const mockedConnect = jest.mocked(Onyx.connectWithoutView);
const mockedJoin = jest.mocked(joinSharedSession);
const mockedRespond = jest.mocked(respondToSessionInvite);
const mockedSendSave = jest.mocked(
  DrinkingSessionActions.sendPendingLiveSessionSave,
);
const mockedHasPending = jest.mocked(
  DrinkingSessionActions.hasPendingSessionWrite,
);
const mockedFlush = jest.mocked(SequentialQueue.flush);
const mockedWaitForIdle = jest.mocked(SequentialQueue.waitForIdle);
const mockedAdopt = jest.mocked(DrinkingSessionActions.adoptLiveSession);
const mockedClearBuffer = jest.mocked(DrinkingSessionActions.clearLiveBufferOf);

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);

type OnyxConnection = {key: string; callback: (value: unknown) => void};
// What the modules connected with as they loaded, before the mocks are cleared.
const connections = mockedConnect.mock.calls.map(
  ([options]) => options as unknown as OnyxConnection,
);
/** The user's own data, as every connected module has it from now on. */
const setInvites = (invites: Record<string, unknown> | undefined) =>
  connections
    .filter(({key}) => key === ONYXKEYS.USER_DATA_LIST)
    .forEach(({callback}) => callback({'uid-me': {session_invites: invites}}));

const SHARED = '-Nshared00000000000';
const SOLO = '-Nsolo0000000000000';
const OLD = '-Nold00000000000000';

function slice(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: SHARED,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    shared: true,
    start_time: 1_000,
    end_time: 1_000,
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    blackout: false,
    note: '',
    ...overrides,
  };
}

/**
 * Answer the action's one-shot Onyx reads: the joiner's slice in the cached
 * sessions (or nothing, to time out), and the last applied update id.
 */
function serveOnyx(ownSlice: DrinkingSession | undefined, lastUpdateID = 42) {
  mockedConnect.mockImplementation((({
    key,
    callback,
  }: {
    key: string;
    callback: (value: unknown) => void;
  }) => {
    // As in Onyx, the first value arrives after `connect` has returned.
    Promise.resolve().then(() => {
      if (key === ONYXKEYS.CACHED_DRINKING_SESSIONS && ownSlice) {
        callback({'uid-me': {[SHARED]: ownSlice}});
      }
      if (key === ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT) {
        callback(lastUpdateID);
      }
    });
    return {id: key};
  }) as never);
}

function httpError(status: number) {
  return new HttpsError({message: 'failed', status: String(status)});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedSendSave.mockReturnValue(false);
  mockedHasPending.mockReturnValue(false);
  mockedWaitForIdle.mockResolvedValue(undefined);
  mockedRequest.mockResolvedValue({jsonCode: 200});
  MatchesStore.clearMatches();
  setInvites(undefined);
  serveOnyx(slice());
});

describe('joinAndOpenSharedSession', () => {
  it('joins by code and opens the session in the live buffer (200)', async () => {
    mockedJoin.mockResolvedValue(SHARED);

    await expect(joinAndOpenSharedSession({code: 'ABC234'})).resolves.toEqual({
      sessionId: SHARED,
      isOpen: true,
    });

    expect(mockedJoin).toHaveBeenCalledWith('ABC234', {});
    // The join counts as acknowledged at the update it was applied with.
    expect(mockedAdopt).toHaveBeenCalledWith(slice(), SHARED, 42);
  });

  it('lets the own session send its writes, then sends the choice with the confirmation', async () => {
    mockedJoin.mockResolvedValue(SHARED);
    mockedSendSave.mockReturnValue(true);
    const request = {
      confirmFriendship: true,
      ownSession: {
        sessionId: SOLO,
        mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE,
      },
    };

    await joinAndOpenSharedSession({code: 'ABC234'}, request);

    expect(mockedSendSave).toHaveBeenCalledWith(SOLO);
    expect(mockedFlush).toHaveBeenCalled();
    expect(mockedWaitForIdle.mock.invocationCallOrder[0]).toBeLessThan(
      mockedJoin.mock.invocationCallOrder[0],
    );
    expect(mockedJoin).toHaveBeenCalledWith('ABC234', request);
  });

  it('refuses to move drinks that have not reached the server, sending nothing', async () => {
    mockedSendSave.mockReturnValue(true);
    mockedHasPending.mockReturnValue(true);

    const joining = joinAndOpenSharedSession(
      {code: 'ABC234'},
      {
        ownSession: {
          sessionId: SOLO,
          mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE,
        },
      },
    );

    await expect(joining).rejects.toBeInstanceOf(OwnSessionStillSavingError);
    expect(mockedJoin).not.toHaveBeenCalled();
    expect(getJoinErrorKind(new OwnSessionStillSavingError())).toBe(
      'still_saving',
    );
  });

  it('stops waiting for the queue after ten seconds', async () => {
    jest.useFakeTimers();
    try {
      mockedSendSave.mockReturnValue(true);
      mockedHasPending.mockReturnValue(true);
      mockedWaitForIdle.mockReturnValue(new Promise(() => {}));

      const joining = joinAndOpenSharedSession(
        {code: 'ABC234'},
        {
          ownSession: {
            sessionId: SOLO,
            mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE,
          },
        },
      ).catch((error: unknown) => error);
      await jest.advanceTimersByTimeAsync(10_000);

      expect(getJoinErrorKind(await joining)).toBe('still_saving');
      expect(mockedJoin).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('still joins when keeping a session whose writes are still on their way', async () => {
    mockedSendSave.mockReturnValue(true);
    mockedHasPending.mockReturnValue(true);
    mockedJoin.mockResolvedValue(SHARED);

    await expect(
      joinAndOpenSharedSession(
        {code: 'ABC234'},
        {
          ownSession: {
            sessionId: SOLO,
            mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP,
          },
        },
      ),
    ).resolves.toEqual({sessionId: SHARED, isOpen: true});
  });

  it('lets the session it leaves send its drinks first, then names it', async () => {
    mockedJoin.mockResolvedValue(SHARED);
    mockedSendSave.mockReturnValue(true);
    await joinAndOpenSharedSession({code: 'ABC234'}, {leaveSessionId: OLD});
    expect(mockedSendSave).toHaveBeenCalledWith(OLD);
    expect(mockedWaitForIdle.mock.invocationCallOrder[0]).toBeLessThan(
      mockedJoin.mock.invocationCallOrder[0],
    );
    expect(mockedJoin).toHaveBeenCalledWith('ABC234', {leaveSessionId: OLD});
  });

  it('leaves no session whose drinks have not reached the server', async () => {
    mockedSendSave.mockReturnValue(true);
    mockedHasPending.mockReturnValue(true);
    await expect(
      joinAndOpenSharedSession({code: 'ABC234'}, {leaveSessionId: OLD}),
    ).rejects.toBeInstanceOf(OwnSessionStillSavingError);
    expect(mockedJoin).not.toHaveBeenCalled();
  });

  it('accepts an invite through the respond call', async () => {
    mockedRespond.mockResolvedValue(SHARED);

    await joinAndOpenSharedSession(
      {inviteSessionId: SHARED},
      {confirmFriendship: true},
    );

    expect(mockedRespond).toHaveBeenCalledWith(SHARED, {
      confirmFriendship: true,
      accept: true,
    });
    expect(mockedJoin).not.toHaveBeenCalled();
  });

  it('leaves the buffer alone when the joined session is no longer live', async () => {
    mockedJoin.mockResolvedValue(SHARED);
    serveOnyx(slice({ongoing: false}));

    await expect(joinAndOpenSharedSession({code: 'ABC234'})).resolves.toEqual({
      sessionId: SHARED,
      isOpen: false,
    });
    expect(mockedAdopt).not.toHaveBeenCalled();
  });

  it('takes a moved session out of the buffer when the joined one cannot open', async () => {
    mockedJoin.mockResolvedValue(SHARED);
    serveOnyx(slice({ongoing: false}));

    await joinAndOpenSharedSession(
      {code: 'ABC234'},
      {
        ownSession: {
          sessionId: SOLO,
          mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.MOVE,
        },
      },
    );

    expect(mockedClearBuffer).toHaveBeenCalledWith(SOLO);
  });

  it('leaves a kept session alone when the joined one cannot open', async () => {
    mockedJoin.mockResolvedValue(SHARED);
    serveOnyx(slice({ongoing: false}));

    await joinAndOpenSharedSession(
      {code: 'ABC234'},
      {
        ownSession: {
          sessionId: SOLO,
          mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP,
        },
      },
    );

    expect(mockedClearBuffer).not.toHaveBeenCalled();
  });

  it('waits past the ended copy of an earlier stay when someone comes back', async () => {
    mockedJoin.mockResolvedValue(SHARED);
    let deliver: (value: unknown) => void = () => {};
    serveOnyx(undefined);
    const serve = mockedConnect.getMockImplementation();
    mockedConnect.mockImplementation(((options: {
      key: string;
      callback: (value: unknown) => void;
    }) => {
      if (options.key === ONYXKEYS.CACHED_DRINKING_SESSIONS) {
        deliver = options.callback;
      }
      return serve?.(options as never);
    }) as never);

    const joining = joinAndOpenSharedSession({code: 'ABC234'});
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
    deliver({
      'uid-me': {[SHARED]: slice({ongoing: false, member_status: 'left'})},
    });
    deliver({'uid-me': {[SHARED]: slice()}});

    await expect(joining).resolves.toEqual({sessionId: SHARED, isOpen: true});
    expect(mockedAdopt).toHaveBeenCalledWith(slice(), SHARED, 42);
  });

  it('gives up opening when the slice never arrives', async () => {
    jest.useFakeTimers();
    try {
      mockedJoin.mockResolvedValue(SHARED);
      serveOnyx(undefined);

      const joining = joinAndOpenSharedSession({code: 'ABC234'});
      await jest.advanceTimersByTimeAsync(15_000);

      await expect(joining).resolves.toEqual({
        sessionId: SHARED,
        isOpen: false,
      });
      expect(mockedAdopt).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    [CONST.HTTP_STATUS.PRECONDITION_REQUIRED, 'needs_friendship'],
    [CONST.HTTP_STATUS.CONFLICT, 'conflict'],
    [CONST.HTTP_STATUS.FORBIDDEN, 'unable'],
    [CONST.HTTP_STATUS.NOT_FOUND, 'not_found'],
    [CONST.HTTP_STATUS.TOO_MANY_REQUESTS, 'rate_limited'],
  ])('rejects a %s without opening anything (%s)', async (status, kind) => {
    mockedJoin.mockRejectedValue(httpError(status));

    const error = await joinAndOpenSharedSession({code: 'ABC234'}).catch(
      (caught: unknown) => caught,
    );

    expect(getJoinErrorKind(error)).toBe(kind);
    expect(mockedAdopt).not.toHaveBeenCalled();
  });
});

describe('navigateToJoinedSession', () => {
  // The module's own connection, made when it was loaded: what it is handed is
  // what this device holds of the shared sessions.
  const connection = [
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- reads the mock's calls, connects nothing
    ...jest.mocked(Onyx.connect).mock.calls,
    ...mockedConnect.mock.calls,
  ].find(([{key}]) => key === ONYXKEYS.COLLECTION.SHARED_SESSION);
  const holdShared = (targetUid: string, isDeleted = false) =>
    (connection?.[0].callback as unknown as (value: unknown) => void)({
      [`${ONYXKEYS.COLLECTION.SHARED_SESSION}${SHARED}`]: {
        members: {'uid-me': {role: 'member', status: 'active'}},
        entries: {
          drink: {
            ts: 1000,
            key: 'beer',
            count: 1,
            author_uid: 'uid-host',
            target_uid: targetUid,
            ...(isDeleted && {deleted: true}),
          },
        },
      },
    });
  const opened = () =>
    jest.mocked(Navigation.navigate).mock.calls.map(([route]) => route);
  const LIVE = ROUTES.DRINKING_SESSION_LIVE.getRoute(SHARED);
  let runFrame: (() => void) | undefined;
  let frames: jest.SpyInstance;
  beforeEach(() => {
    runFrame = undefined;
    frames = jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation(callback => {
        runFrame = () => callback(0);
        return 1;
      });
  });
  afterEach(() => frames.mockRestore());

  it('asks about the drinks nobody has claimed, over the live screen', () => {
    holdShared(CONST.SHARED_SESSION.UNCLAIMED_TARGET);
    navigateToJoinedSession(SHARED, true);
    expect(Navigation.resetToHome).toHaveBeenCalledTimes(1);
    // Not at once: the live screen has to be there to be opened over.
    expect(opened()).toEqual([LIVE]);
    runFrame?.();
    expect(opened()).toEqual([
      LIVE,
      ROUTES.DRINKING_SESSION_CLAIM.getRoute(SHARED),
    ]);
  });

  it('opens just the live screen when there is nothing to claim', () => {
    holdShared('uid-host');
    navigateToJoinedSession(SHARED, true);
    holdShared(CONST.SHARED_SESSION.UNCLAIMED_TARGET, true);
    navigateToJoinedSession(SHARED, true);
    expect(opened()).toEqual([LIVE, LIVE]);
    expect(runFrame).toBeUndefined();
  });

  it('stays on Home when the session is not live here', () => {
    holdShared(CONST.SHARED_SESSION.UNCLAIMED_TARGET);
    navigateToJoinedSession(SHARED, false);
    expect(opened()).toEqual([]);
  });
});

describe('the nearby match with the friend who invited', () => {
  const match = {
    at: 1,
    expires_at: Date.now() + 60 * 60 * 1000,
    action: 'invite' as const,
  };
  const shown = () => Object.keys(MatchesStore.getMatches());
  const dismissal = [
    SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH,
    {deviceId: 'phone', friendId: 'kuba'},
  ];

  beforeEach(() => {
    MatchesStore.setMatches({kuba: match, eva: match});
    setInvites({
      [SHARED]: {session_id: SHARED, invited_by: 'kuba', invited_at: 1},
      [OLD]: {session_id: OLD, invited_by: 'eva', invited_at: 1},
    });
  });

  it('is finished by accepting the invite', async () => {
    let shownMeanwhile: string[] | undefined;
    mockedRespond.mockImplementation(() => {
      shownMeanwhile = shown();
      // The answer takes the invite away.
      setInvites(undefined);
      return Promise.resolve(SHARED);
    });
    await joinAndOpenSharedSession({inviteSessionId: SHARED});
    expect(shownMeanwhile).toEqual(['eva']);
    expect(shown()).toEqual(['eva']);
    expect(mockedRequest.mock.calls).toEqual([dismissal]);
  });

  it('is finished by joining the same session with its code', async () => {
    mockedJoin.mockImplementation(() => {
      setInvites(undefined);
      return Promise.resolve(SHARED);
    });
    await joinAndOpenSharedSession({code: 'ABC234'});
    expect(shown()).toEqual(['eva']);
    expect(mockedRequest.mock.calls).toEqual([dismissal]);
  });

  it.each([404, 409, 428])(
    'stays when the join is refused (%d)',
    async status => {
      mockedRespond.mockRejectedValue(httpError(status));
      mockedJoin.mockRejectedValue(httpError(status));
      await expect(
        joinAndOpenSharedSession({inviteSessionId: SHARED}),
      ).rejects.toThrow();
      await expect(
        joinAndOpenSharedSession({code: 'ABC234'}),
      ).rejects.toThrow();
      expect(shown().sort()).toEqual(['eva', 'kuba']);
      expect(mockedRequest).not.toHaveBeenCalled();
    },
  );

  it('stays when another session is joined', async () => {
    setInvites({[OLD]: {session_id: OLD, invited_by: 'kuba', invited_at: 1}});
    mockedJoin.mockResolvedValue(SHARED);
    await joinAndOpenSharedSession({code: 'ABC234'});
    expect(shown()).toEqual(['kuba', 'eva']);
    expect(mockedRequest).not.toHaveBeenCalled();
  });
});
