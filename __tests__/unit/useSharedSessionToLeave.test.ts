/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Which live shared session joining or sharing another one takes the user out
 * of, and what they read about it first (Sessions v2 W6b, contract 1.3).
 */
import {renderHook} from '@testing-library/react-native';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionToLeave from '@hooks/useSharedSessionToLeave';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import serverSessionCopy from '../utils/serverSessionCopy';

const ME = 'me';
const SAM = 'sam';

let mockIsEnabled = true;
let mockStored: Record<string, DrinkingSession> | undefined;
let mockShared: Record<string, SharedSession> = {};

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {...actual, __esModule: true, useOnyx: () => [mockShared]};
});
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

function stored(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    shared: true,
    ongoing: true,
    start_time: 1000,
    end_time: 1000,
    ...overrides,
  };
}

/** The shared document of `id`, held here, and the user's own copy of it. */
function hold(id: string, me: Record<string, unknown> = {}) {
  const document = {
    start_time: 1000,
    end_time: 1000,
    ongoing: true,
    admin_uid: SAM,
    members: {
      [SAM]: {role: 'admin', status: 'active', joined_at: 1},
      [ME]: {role: 'member', status: 'active', joined_at: 2, ...me},
    },
    member_profiles: {[SAM]: {display_name: 'Sam'}},
  } as unknown as SharedSession;
  mockShared[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${id}`] = document;
  mockStored = {...mockStored, [id]: serverSessionCopy(id, document, ME)};
}

type Params = Parameters<typeof useSharedSessionToLeave>[0];
const toLeave = (params: Params = {exceptSessionId: undefined}) =>
  renderHook(() => useSharedSessionToLeave(params)).result.current;

const SAMS = 'sharedSessionAdmin.leaveCurrent:{"displayName":"Sam"}';

beforeEach(() => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockStored = undefined;
  mockShared = {};
  hold('a');
});

describe('useSharedSessionToLeave', () => {
  it('is the live shared session the user is in, with whose it is', () => {
    expect(toLeave()).toEqual({sessionId: 'a', notice: SAMS});
  });

  it('is none without one, and for the one being joined', () => {
    expect(toLeave({exceptSessionId: 'a'})).toBeUndefined();
    mockStored = {solo: stored({shared: undefined})};
    expect(toLeave()).toBeUndefined();
    expect(useOpenSharedSession).toHaveBeenLastCalledWith(undefined, false);
  });

  it('is none with shared sessions off, or with nothing left to share', () => {
    expect(
      toLeave({exceptSessionId: undefined, isNeeded: false}),
    ).toBeUndefined();
    mockIsEnabled = false;
    expect(toLeave()).toBeUndefined();
    expect(
      toLeave({exceptSessionId: undefined, namedSessionId: 'b'}),
    ).toBeUndefined();
  });

  it("doesn't take the user for a member while it can't tell", () => {
    // Their own copy is here, and it doesn't say who the host is.
    mockShared = {};
    expect(toLeave()).toEqual({
      sessionId: 'a',
      notice: 'sharedSessionAdmin.leaveCurrentUnknown',
    });
    expect(useOpenSharedSession).toHaveBeenLastCalledWith('a', true);
  });

  it("goes by the server's word over its own, and reads that session", () => {
    expect(toLeave({exceptSessionId: undefined, namedSessionId: 'b'})).toEqual({
      sessionId: 'b',
      notice: 'sharedSessionAdmin.leaveCurrentUnknown',
    });
    expect(useOpenSharedSession).toHaveBeenLastCalledWith('b', true);

    // Once it has arrived, the line says whose it is.
    hold('b');
    expect(
      toLeave({exceptSessionId: undefined, namedSessionId: 'b'})?.notice,
    ).toBe(SAMS);
  });

  it('has nothing more to say about one the user has just left', () => {
    hold('a', {pending_removal: true});
    expect(toLeave()).toEqual({sessionId: 'a', notice: undefined});
  });
});
