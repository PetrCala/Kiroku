/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

import {act, renderHook} from '@testing-library/react-native';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useSharedSessionJoin from '@hooks/useSharedSessionJoin';
import useSharedSessionToLeave from '@hooks/useSharedSessionToLeave';
import HttpsError from '@libs/Errors/HttpsError';
import {
  navigateToJoinedSession,
  OwnSessionStillSavingError,
} from '@userActions/SessionJoin';
import {joinAndOpenSharedSession} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: jest.fn(),
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: jest.fn(),
}));
// The real error mapping runs; nothing below it is reached.
jest.mock('@libs/API', () => ({
  read: jest.fn(),
  write: jest.fn(),
  makeRequestWithSideEffects: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@libs/Network/SequentialQueue', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), resetToHome: jest.fn()},
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(() => ({currentUser: {uid: 'uid-me'}})),
}));
jest.mock('@userActions/SessionJoin', () => ({
  ...jest.requireActual<Record<string, unknown>>('@userActions/SessionJoin'),
  navigateToJoinedSession: jest.fn(),
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    '@userActions/SharedSessionJoin',
  ),
  joinAndOpenSharedSession: jest.fn(),
}));

const mockedUseOnyx = jest.mocked(useOnyx);
const mockedStored = jest.mocked(useCurrentUserDrinkingSessions);
const mockedToLeave = jest.mocked(useSharedSessionToLeave);
const mockedJoin = jest.mocked(joinAndOpenSharedSession);
const mockedNavigate = jest.mocked(navigateToJoinedSession);

const SHARED = '-Nshared00000000000';
const SOLO = '-Nsolo0000000000000';
const CURRENT = '-Ncurrent0000000000';
const ELSEWHERE = '-Nelsewhere00000000';
const {MOVE, KEEP} = CONST.SHARED_SESSION.OWN_SESSION_MODE;

function solo(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: SOLO,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: 1_000,
    end_time: 1_000,
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    blackout: false,
    note: '',
    entries: {e1: {ts: 1_000, key: CONST.DRINKS.KEYS.BEER, count: 3}},
    ...overrides,
  } as DrinkingSession;
}

function httpError(status: number) {
  return new HttpsError({message: 'failed', status: String(status)});
}

/** The 409 of someone who is in another live shared session. */
function leaveRequired(sessionId?: string) {
  return new HttpsError({
    message: 'failed',
    status: String(CONST.HTTP_STATUS.CONFLICT),
    data: {
      jsonCode: CONST.HTTP_STATUS.CONFLICT,
      onyxData: [],
      code: CONST.SHARED_SESSION.OP_ERROR_CODE.LEAVE_CURRENT_REQUIRED,
      ...(sessionId && {current_session_id: sessionId}),
    },
  });
}

/** The user is in `known`, as far as this device can tell. */
function setCurrent(known: string | undefined) {
  mockedToLeave.mockImplementation(({namedSessionId}) => {
    const sessionId = namedSessionId ?? known;
    return sessionId ? {sessionId, notice: `leave ${sessionId}`} : undefined;
  });
}

function setBuffer(buffered: DrinkingSession | undefined) {
  mockedUseOnyx.mockReturnValue([buffered, {status: 'loaded'}] as never);
}

function render(isFriendsWithHost: boolean | undefined = true) {
  return renderHook(() =>
    useSharedSessionJoin({target: {code: 'ABC234'}, isFriendsWithHost}),
  );
}

async function join(result: ReturnType<typeof render>['result']) {
  await act(async () => {
    result.current.join();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  setBuffer(undefined);
  setCurrent(undefined);
  mockedStored.mockReturnValue(undefined);
});

describe('useSharedSessionJoin', () => {
  it('joins and opens the session (200)', async () => {
    mockedJoin.mockResolvedValue({sessionId: SHARED, isOpen: true});
    const {result} = render();

    await join(result);

    expect(mockedJoin).toHaveBeenCalledWith(
      {code: 'ABC234'},
      {confirmFriendship: undefined, ownSession: undefined},
    );
    expect(mockedNavigate).toHaveBeenCalledWith(SHARED, true);
  });

  it('sends one join for a double tap', async () => {
    mockedJoin.mockReturnValue(new Promise(() => {}));
    const {result} = render();

    await act(async () => {
      result.current.join();
      result.current.join();
      await Promise.resolve();
    });

    expect(mockedJoin).toHaveBeenCalledTimes(1);
  });

  it('confirms the friendship from the start when not friends with the host', async () => {
    mockedJoin.mockResolvedValue({sessionId: SHARED, isOpen: true});
    const {result} = render(false);

    expect(result.current.shouldConfirmFriendship).toBe(true);
    await join(result);

    expect(mockedJoin).toHaveBeenCalledWith(
      {code: 'ABC234'},
      expect.objectContaining({confirmFriendship: true}),
    );
  });

  it('shows the confirmation on a 428, and the next try confirms', async () => {
    mockedJoin.mockRejectedValueOnce(
      httpError(CONST.HTTP_STATUS.PRECONDITION_REQUIRED),
    );
    // The host isn't known up front (an invite without host_uid).
    const {result} = render(undefined);
    expect(result.current.shouldConfirmFriendship).toBe(false);

    await join(result);

    expect(result.current.shouldConfirmFriendship).toBe(true);
    expect(result.current.errorKind).toBeUndefined();
    expect(result.current.isJoining).toBe(false);
    expect(mockedNavigate).not.toHaveBeenCalled();

    mockedJoin.mockResolvedValueOnce({sessionId: SHARED, isOpen: true});
    await join(result);

    expect(mockedJoin).toHaveBeenLastCalledWith(
      {code: 'ABC234'},
      expect.objectContaining({confirmFriendship: true}),
    );
    expect(mockedNavigate).toHaveBeenCalledWith(SHARED, true);
  });

  it('offers to move the own drinks first, and keeps them when asked', async () => {
    setBuffer(solo());
    mockedJoin.mockResolvedValue({sessionId: SHARED, isOpen: true});
    const {result} = render();

    expect(result.current.ownSessionOffer).toEqual({
      sessionId: SOLO,
      drinkCount: 3,
      type: 'choose',
    });
    expect(result.current.ownSessionMode).toBe(MOVE);

    act(() => result.current.setOwnSessionMode(KEEP));
    await join(result);

    expect(mockedJoin).toHaveBeenCalledWith(
      {code: 'ABC234'},
      {
        confirmFriendship: undefined,
        ownSession: {sessionId: SOLO, mode: KEEP},
      },
    );
  });

  it('keeps a session with photos separate, with nothing to choose', async () => {
    setBuffer(solo());
    mockedStored.mockReturnValue({
      [SOLO]: solo({
        photos: {p1: {path: 'p', w: 1, h: 1, added_at: 1, added_by: 'me'}},
      }),
    });
    mockedJoin.mockResolvedValue({sessionId: SHARED, isOpen: true});
    const {result} = render();

    expect(result.current.ownSessionOffer?.type).toBe('keep');
    expect(result.current.ownSessionMode).toBe(KEEP);
    await join(result);

    expect(mockedJoin).toHaveBeenCalledWith(
      {code: 'ABC234'},
      expect.objectContaining({ownSession: {sessionId: SOLO, mode: KEEP}}),
    );
  });

  it('switches to keep separate when the server refuses the move (409)', async () => {
    setBuffer(solo());
    mockedJoin.mockRejectedValueOnce(httpError(CONST.HTTP_STATUS.CONFLICT));
    const {result} = render();

    await join(result);

    expect(result.current.didRefuseMove).toBe(true);
    expect(result.current.ownSessionMode).toBe(KEEP);
    expect(result.current.errorKind).toBe('conflict');
  });

  it('says which session it leaves, and names it in the join', async () => {
    setCurrent(CURRENT);
    mockedJoin.mockResolvedValue({sessionId: SHARED, isOpen: true});
    const {result} = renderHook(() =>
      useSharedSessionJoin({
        target: {inviteSessionId: SHARED},
        isFriendsWithHost: true,
        joiningSessionId: SHARED,
      }),
    );
    expect(mockedToLeave).toHaveBeenLastCalledWith({
      exceptSessionId: SHARED,
      namedSessionId: undefined,
    });
    expect(result.current.leaveNotice).toBe(`leave ${CURRENT}`);

    await join(result);
    expect(mockedJoin).toHaveBeenCalledWith(
      {inviteSessionId: SHARED},
      expect.objectContaining({leaveSessionId: CURRENT}),
    );
  });

  it('asks about the session the server names, and the next try leaves it', async () => {
    mockedJoin.mockRejectedValueOnce(leaveRequired(ELSEWHERE));
    const {result} = render();
    expect(result.current.leaveNotice).toBeUndefined();

    await join(result);
    expect(result.current.leaveNotice).toBe(`leave ${ELSEWHERE}`);
    expect(result.current.errorKind).toBeUndefined();
    expect(result.current.isJoining).toBe(false);
    expect(mockedNavigate).not.toHaveBeenCalled();
    expect(mockedJoin).toHaveBeenCalledTimes(1);

    mockedJoin.mockResolvedValueOnce({sessionId: SHARED, isOpen: true});
    await join(result);
    expect(mockedJoin).toHaveBeenLastCalledWith(
      {code: 'ABC234'},
      expect.objectContaining({leaveSessionId: ELSEWHERE}),
    );
    expect(mockedNavigate).toHaveBeenCalledWith(SHARED, true);
  });

  it('asks again when the server names another one than it was told', async () => {
    setCurrent(CURRENT);
    mockedJoin.mockRejectedValueOnce(leaveRequired(ELSEWHERE));
    const {result} = render();
    await join(result);
    expect(result.current.leaveNotice).toBe(`leave ${ELSEWHERE}`);
  });

  it('asks for the friendship and then for the leave, and sends both', async () => {
    mockedJoin
      .mockRejectedValueOnce(httpError(CONST.HTTP_STATUS.PRECONDITION_REQUIRED))
      .mockRejectedValueOnce(leaveRequired(ELSEWHERE))
      .mockResolvedValueOnce({sessionId: SHARED, isOpen: true});
    const {result} = render(undefined);

    await join(result);
    expect(result.current.shouldConfirmFriendship).toBe(true);
    expect(result.current.leaveNotice).toBeUndefined();
    await join(result);
    expect(result.current.leaveNotice).toBe(`leave ${ELSEWHERE}`);
    await join(result);

    expect(mockedJoin).toHaveBeenLastCalledWith(
      {code: 'ABC234'},
      expect.objectContaining({
        confirmFriendship: true,
        leaveSessionId: ELSEWHERE,
      }),
    );
  });

  it("doesn't take that answer for a refused move", async () => {
    setBuffer(solo());
    mockedJoin.mockRejectedValueOnce(leaveRequired(ELSEWHERE));
    const {result} = render();
    await join(result);
    expect(result.current.didRefuseMove).toBe(false);
    expect(result.current.ownSessionMode).toBe(MOVE);

    mockedJoin.mockResolvedValueOnce({sessionId: SHARED, isOpen: true});
    await join(result);
    expect(mockedJoin).toHaveBeenLastCalledWith(
      {code: 'ABC234'},
      expect.objectContaining({
        ownSession: {sessionId: SOLO, mode: MOVE},
        leaveSessionId: ELSEWHERE,
      }),
    );
  });

  it.each([
    ['names none', undefined],
    ['still asks for the one it was given', CURRENT],
  ])('says so when the server %s', async (_case, named) => {
    setCurrent(CURRENT);
    mockedJoin.mockRejectedValueOnce(leaveRequired(named));
    const {result} = render();
    await join(result);
    expect(result.current.errorKind).toBe('leave_current_required');
  });

  it('says the drinks are still saving when the move could not start', async () => {
    setBuffer(solo());
    mockedJoin.mockRejectedValueOnce(new OwnSessionStillSavingError());
    const {result} = render();

    await join(result);

    expect(result.current.errorKind).toBe('still_saving');
    expect(result.current.ownSessionMode).toBe(MOVE);
  });

  it.each([
    [CONST.HTTP_STATUS.FORBIDDEN, 'unable'],
    [CONST.HTTP_STATUS.NOT_FOUND, 'not_found'],
    [CONST.HTTP_STATUS.TOO_MANY_REQUESTS, 'rate_limited'],
    [CONST.HTTP_STATUS.CONFLICT, 'conflict'],
  ])('maps a %s to %s and lets the user try again', async (status, kind) => {
    mockedJoin.mockRejectedValueOnce(httpError(status));
    const {result} = render();

    await join(result);

    expect(result.current.errorKind).toBe(kind);
    expect(result.current.isJoining).toBe(false);
    expect(result.current.didRefuseMove).toBe(false);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });
});
