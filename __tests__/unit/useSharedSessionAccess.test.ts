/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the signed-in user may do with a session once it may be shared
 * (Sessions v2 W6a): whether it is shared, whether they may end it, and
 * whether the live screen offers Invite. Only the admin ends a shared session;
 * the admin, or any member while "members can invite" is on, invites. Without
 * the whole shared document the server judges both, so neither is hidden.
 */
import {renderHook} from '@testing-library/react-native';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';

const SESSION_ID = '-Nsession1';
const UID = 'uid-me';
const OTHER = 'uid-other';
const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}`;

let mockOnyx: Record<string, unknown> = {};
let mockStored: Record<string, DrinkingSession> | undefined;
let mockIsEnabled = true;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-me'}}}),
}));

function liveSession(
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: 0,
    end_time: 0,
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    ...overrides,
  };
}

function sharedDocument(
  adminUid: string,
  overrides: Partial<SharedSession> = {},
): SharedSession {
  const memberUid = adminUid === UID ? OTHER : UID;
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: 0,
    end_time: 0,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: adminUid,
    members: {
      [adminUid]: {
        role: CONST.SESSION.MEMBER_ROLE.ADMIN,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
      [memberUid]: {
        role: CONST.SESSION.MEMBER_ROLE.MEMBER,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
    },
    ...overrides,
  };
}

function access(session: DrinkingSession | undefined = liveSession()) {
  return renderHook(() => useSharedSessionAccess(SESSION_ID, session)).result
    .current;
}

beforeEach(() => {
  mockOnyx = {};
  mockStored = undefined;
  mockIsEnabled = true;
});

describe('useSharedSessionAccess', () => {
  it('lets the owner of a solo session end it and invite to it', () => {
    expect(access()).toMatchObject({
      isShared: false,
      canEnd: true,
      canInvite: true,
    });
  });

  it('offers no invite with shared sessions off, or for a past or legacy session', () => {
    mockIsEnabled = false;
    expect(access().canInvite).toBe(false);
    mockIsEnabled = true;
    expect(access(liveSession({ongoing: false})).canInvite).toBe(false);
    expect(access(liveSession({schema_version: undefined})).canInvite).toBe(
      false,
    );
  });

  it('knows a promoted session from its stored projection, flag or not', () => {
    mockIsEnabled = false;
    mockStored = {[SESSION_ID]: liveSession({shared: true})};
    expect(access().isShared).toBe(true);
  });

  it('lets the admin end the shared session and invite', () => {
    mockOnyx[SHARED_KEY] = sharedDocument(UID);
    expect(access()).toMatchObject({
      isShared: true,
      canEnd: true,
      canInvite: true,
    });
  });

  it('gives a member no end, and an invite only while members may invite', () => {
    mockOnyx[SHARED_KEY] = sharedDocument(OTHER);
    expect(access()).toMatchObject({
      isShared: true,
      canEnd: false,
      canInvite: true,
    });

    mockOnyx[SHARED_KEY] = sharedDocument(OTHER, {members_can_invite: false});
    expect(access().canInvite).toBe(false);
  });

  it('gives the host the name, the times and the people, and a member the way out', () => {
    mockOnyx[SHARED_KEY] = sharedDocument(UID);
    expect(access()).toMatchObject({
      isAdmin: true,
      isActiveMember: true,
      canLeave: true,
      canManageMembers: true,
      canRename: true,
      canSetTimes: true,
    });
    mockOnyx[SHARED_KEY] = sharedDocument(OTHER);
    expect(access()).toMatchObject({
      isAdmin: false,
      isActiveMember: true,
      canLeave: true,
      canManageMembers: false,
      canRename: false,
      canSetTimes: false,
    });
  });

  it('leaves the host of an ended session only its name and times', () => {
    mockOnyx[SHARED_KEY] = sharedDocument(UID, {ongoing: false});
    expect(access(liveSession({ongoing: false}))).toMatchObject({
      canLeave: false,
      canManageMembers: false,
      canRename: true,
      canSetTimes: true,
    });
  });

  it('offers no way out twice, and none from a solo session', () => {
    const leaving = sharedDocument(OTHER);
    leaving.members[UID] = {...leaving.members[UID], pending_removal: true};
    mockOnyx[SHARED_KEY] = leaving;
    expect(access()).toMatchObject({isActiveMember: true, canLeave: false});

    mockOnyx = {};
    expect(access()).toMatchObject({
      isAdmin: false,
      isActiveMember: false,
      canLeave: false,
      canManageMembers: false,
      canRename: true,
      canSetTimes: true,
    });
  });

  it.each([
    CONST.SHARED_SESSION.MEMBER_STATUS.LEFT,
    CONST.SHARED_SESSION.MEMBER_STATUS.REMOVED,
  ])('gives nobody who %s anything to do in it', memberStatus => {
    mockStored = {
      [SESSION_ID]: liveSession({
        shared: true,
        ongoing: false,
        member_status: memberStatus,
      }),
    };
    expect(access(mockStored[SESSION_ID])).toEqual({
      isShared: true,
      sharedSession: undefined,
      canEnd: false,
      canInvite: false,
      isAdmin: false,
      isActiveMember: false,
      canLeave: false,
      canManageMembers: false,
      canRename: false,
      canSetTimes: false,
      formerStatus: memberStatus,
    });
  });

  it('believes the session itself when the user has come back to it', () => {
    // Their copy still says they left until the server's news of it lands.
    mockStored = {
      [SESSION_ID]: liveSession({shared: true, member_status: 'left'}),
    };
    mockOnyx[SHARED_KEY] = sharedDocument(OTHER);
    expect(access()).toMatchObject({
      formerStatus: undefined,
      isActiveMember: true,
      canLeave: true,
    });
  });

  it('changes nothing in a shared session with the flag off', () => {
    mockIsEnabled = false;
    mockOnyx[SHARED_KEY] = sharedDocument(UID);
    expect(access()).toMatchObject({
      canLeave: false,
      canManageMembers: false,
      canRename: false,
      canSetTimes: false,
    });
  });

  it('leaves both to the server while the document is missing or partial', () => {
    mockStored = {[SESSION_ID]: liveSession({shared: true})};
    expect(access()).toMatchObject({canEnd: true, canInvite: true});

    // A repeat code fetch on a device that never loaded the session.
    mockOnyx[SHARED_KEY] = {join_code: 'ABC234'};
    expect(access()).toMatchObject({
      isShared: true,
      canEnd: true,
      canInvite: true,
    });
  });
});
