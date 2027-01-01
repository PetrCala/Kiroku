/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API module the action under test calls */
import type {User} from 'firebase/auth';
import showAlert from '@components/Alert';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import Navigation from '@libs/Navigation/Navigation';
import * as NetworkStore from '@libs/Network/NetworkStore';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as GroupSession from '@userActions/GroupSession';
import * as SessionJoin from '@userActions/SessionJoin';
import {inviteFriendsToSession} from '@userActions/SharedSession';
import * as SharedSessionJoin from '@userActions/SharedSessionJoin';
import ROUTES from '@src/ROUTES';

/** What happened, in order. Starting a session must never wait for the rest. */
const mockSteps: string[] = [];

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@libs/Localize', () => ({
  __esModule: true,
  translateLocal: jest.fn((path: string) => path),
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), hmmm: jest.fn()},
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@libs/Network/NetworkStore', () => ({
  __esModule: true,
  isOffline: jest.fn(() => false),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  startLiveDrinkingSession: jest.fn(),
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  getGroupErrorKind: jest.fn(() => 'unknown'),
  withGroupCheck: jest.fn((request: Promise<unknown>) => request),
}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  inviteFriendsToSession: jest.fn(),
}));
jest.mock('@userActions/SessionJoin', () => ({
  __esModule: true,
  navigateToJoinedSession: jest.fn(),
  openJoinedSession: jest.fn(),
  settleOwnSessionWrites: jest.fn(),
  OwnSessionStillSavingError: class extends Error {},
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  __esModule: true,
  settleSessionToLeave: jest.fn(),
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedInvite = jest.mocked(inviteFriendsToSession);
const mockedStart = jest.mocked(DrinkingSession.startLiveDrinkingSession);
const mockedSettle = jest.mocked(SessionJoin.settleOwnSessionWrites);

const GROUP_ID = '-Ngroup00000000000ab';
const SESSION_ID = 'session-1';
const USER = {uid: 'me'} as User;

const isStillInFront = jest.fn(() => true);

/** Let everything that was started and not awaited run to its end. */
const flush = () =>
  new Promise<void>(resolve => {
    setImmediate(resolve);
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockSteps.length = 0;
  isStillInFront.mockReturnValue(true);
  jest.mocked(NetworkStore.isOffline).mockReturnValue(false);
  mockedStart.mockImplementation(async () => {
    mockSteps.push('start');
    return SESSION_ID;
  });
  jest.mocked(SessionJoin.navigateToJoinedSession).mockImplementation(() => {
    mockSteps.push('show');
  });
  jest
    .mocked(SharedSessionJoin.settleSessionToLeave)
    .mockImplementation(async () => {
      mockSteps.push('settle the one to leave');
    });
  mockedSettle.mockImplementation(async () => {
    mockSteps.push('settle');
    return true;
  });
  mockedRequest.mockImplementation(async () => {
    mockSteps.push('put on the page');
    return {};
  });
  mockedInvite.mockImplementation(async () => {
    mockSteps.push('invite');
    return {a: 'invited'};
  });
});

describe('bringGroupIntoSession', () => {
  it('sends the session first, then shows it, then invites', async () => {
    await expect(
      GroupSession.bringGroupIntoSession({
        groupID: GROUP_ID,
        sessionId: SESSION_ID,
        friendIDs: ['a'],
      }),
    ).resolves.toEqual({outcomes: {a: 'invited'}});
    expect(mockSteps).toEqual(['settle', 'put on the page', 'invite']);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.ADD_GROUP_SESSION,
      {groupID: GROUP_ID, session_id: SESSION_ID},
    );
    expect(mockedInvite).toHaveBeenCalledWith(SESSION_ID, ['a']);
  });

  it('notifies nobody when nobody is ticked', async () => {
    await expect(
      GroupSession.bringGroupIntoSession({
        groupID: GROUP_ID,
        sessionId: SESSION_ID,
        friendIDs: [],
      }),
    ).resolves.toEqual({outcomes: {}});
    expect(mockedInvite).not.toHaveBeenCalled();
  });

  it('gets the drinks of the session being left out first', async () => {
    await GroupSession.bringGroupIntoSession({
      groupID: GROUP_ID,
      sessionId: SESSION_ID,
      friendIDs: [],
      leaveSessionId: 'old',
    });
    expect(mockSteps[0]).toBe('settle the one to leave');
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.ADD_GROUP_SESSION,
      {groupID: GROUP_ID, session_id: SESSION_ID, leave_session_id: 'old'},
    );
  });

  it('stops while the session is still saving', async () => {
    mockedSettle.mockResolvedValue(false);
    const error: unknown = await GroupSession.bringGroupIntoSession({
      groupID: GROUP_ID,
      sessionId: SESSION_ID,
      friendIDs: ['a'],
    }).catch((reason: unknown) => reason);
    expect(GroupSession.getGroupSessionErrorKind(error)).toBe('still_saving');
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('keeps the session on the page when only the invites fail', async () => {
    mockedInvite.mockRejectedValue(new Error('boom'));
    await expect(
      GroupSession.bringGroupIntoSession({
        groupID: GROUP_ID,
        sessionId: SESSION_ID,
        friendIDs: ['a'],
      }),
    ).resolves.toEqual({outcomes: {}, inviteError: 'unknown'});
  });
});

describe('startSessionWithGroup', () => {
  const start = () =>
    GroupSession.startSessionWithGroup(
      {groupID: GROUP_ID, friendIDs: ['a']},
      USER,
      'Europe/Prague',
      isStillInFront,
    );

  it('has the session on screen before anything about the group', async () => {
    await start();
    expect(mockSteps.slice(0, 2)).toEqual(['start', 'show']);
    await flush();
    expect(mockSteps).toEqual([
      'start',
      'show',
      'settle',
      'put on the page',
      'invite',
    ]);
    expect(showAlert).not.toHaveBeenCalled();
  });

  it('starts and brings the group in, but shows nothing to a user who has left', async () => {
    mockedStart.mockImplementation(async () => {
      mockSteps.push('start');
      isStillInFront.mockReturnValue(false);
      return SESSION_ID;
    });
    await start();
    await flush();
    expect(mockSteps).toEqual(['start', 'settle', 'put on the page', 'invite']);
  });

  it('starts without a connection, and says that the others were not reached', async () => {
    jest.mocked(NetworkStore.isOffline).mockReturnValue(true);
    await start();
    await flush();
    expect(mockSteps).toEqual(['start', 'show']);
    expect(showAlert).toHaveBeenCalledWith(
      'groups.start.notReachedTitle',
      'groups.start.notReached',
    );
  });

  it.each([
    ['the page', () => mockedRequest.mockRejectedValue(new Error('boom'))],
    ['the invites', () => mockedInvite.mockRejectedValue(new Error('boom'))],
  ])('leaves the user in the session when %s fails', async (_what, fail) => {
    fail();
    await expect(start()).resolves.toBeUndefined();
    await flush();
    expect(showAlert).toHaveBeenCalledTimes(1);
  });

  it('rejects when the session itself did not start', async () => {
    mockedStart.mockRejectedValue(new Error('no session'));
    await expect(start()).rejects.toThrow('no session');
    await flush();
    expect(mockedRequest).not.toHaveBeenCalled();
    expect(showAlert).not.toHaveBeenCalled();
  });
});

describe('a session on the page of a group', () => {
  it('is joined through the screen every join goes through', async () => {
    mockedRequest.mockResolvedValue({joinCode: 'K7QX2M'});
    await GroupSession.joinGroupSession(GROUP_ID, SESSION_ID, isStillInFront);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_SESSION_CODE,
      {groupID: GROUP_ID, sessionID: SESSION_ID},
    );
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.SHARED_SESSION_JOIN.getRoute('K7QX2M'),
    );
  });

  it('leads nowhere when the user has left before the answer', async () => {
    mockedRequest.mockImplementation(async () => {
      isStillInFront.mockReturnValue(false);
      return {joinCode: 'K7QX2M'};
    });
    await GroupSession.joinGroupSession(GROUP_ID, SESSION_ID, isStillInFront);
    expect(Navigation.navigate).not.toHaveBeenCalled();

    isStillInFront.mockReturnValue(true);
    jest.mocked(SessionJoin.openJoinedSession).mockImplementation(() => {
      isStillInFront.mockReturnValue(false);
      return Promise.resolve(true);
    });
    await GroupSession.openGroupSession(SESSION_ID, isStillInFront);
    expect(SessionJoin.navigateToJoinedSession).not.toHaveBeenCalled();
  });

  it('is not joined without a code', async () => {
    mockedRequest.mockRejectedValue(
      new HttpsError({message: 'Nope', status: '404'}),
    );
    await expect(
      GroupSession.joinGroupSession(GROUP_ID, SESSION_ID, isStillInFront),
    ).rejects.toThrow();
    mockedRequest.mockResolvedValue({});
    await expect(
      GroupSession.joinGroupSession(GROUP_ID, SESSION_ID, isStillInFront),
    ).rejects.toThrow();
    expect(Navigation.navigate).not.toHaveBeenCalled();
  });

  it('is opened when the user is in it', async () => {
    jest.mocked(SessionJoin.openJoinedSession).mockResolvedValue(true);
    await GroupSession.openGroupSession(SESSION_ID, isStillInFront);
    expect(SessionJoin.navigateToJoinedSession).toHaveBeenCalledWith(
      SESSION_ID,
      true,
    );
  });
});
