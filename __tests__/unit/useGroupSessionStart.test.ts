/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The button and the sheet that start a session with a group (docs/groups.md, 4.8). */
import {act, renderHook} from '@testing-library/react-native';
import useGroupSessionStart from '@hooks/useGroupSessionStart';
import type {SessionToLeave} from '@hooks/useSharedSessionToLeave';
import DateUtils from '@libs/DateUtils';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as GroupSession from '@userActions/GroupSession';
import {getCurrentSharedSessionId} from '@userActions/SharedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {
  buildGroup,
  buildGroupListItem,
  GROUP_ID,
  GROUP_KEY,
  KUBA,
  ME,
  TERKA,
} from '../utils/groupFixtures';

const LIVE = 'live-session';

/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockStore: Record<string, unknown> = {};
let mockIsLeaving = false;
let mockSessions: Record<string, unknown> | undefined = {};
let mockPreferences: Record<string, unknown> = {};
let mockToLeave: SessionToLeave | undefined;
const mockAskedToLeave = jest.fn();

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useNavigation: () => ({isFocused: () => mockIsInFront}),
}));
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockStore[key], {status: 'loaded'}],
  };
});
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({
    friends: {kuba: true, terka: true},
    timezone: {selected: 'Europe/Prague'},
  }),
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  useIsLeavingLiveSession: () => mockIsLeaving,
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: (params: unknown) => {
    mockAskedToLeave(params);
    return mockToLeave;
  },
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  navigateToOngoingSessionScreen: jest.fn(),
}));
jest.mock('@userActions/GroupSession', () => ({
  __esModule: true,
  bringGroupIntoSession: jest.fn(),
  startSessionWithGroup: jest.fn(),
  getGroupSessionErrorKind: jest.fn((error: {kind: string}) => error.kind),
}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  getCurrentSharedSessionId: jest.fn(),
}));

const mockedBring = jest.mocked(GroupSession.bringGroupIntoSession);
const mockedStart = jest.mocked(GroupSession.startSessionWithGroup);

function hold(
  live?: Record<string, unknown>,
  shared?: Record<string, unknown>,
) {
  mockStore = {
    [GROUP_KEY]: buildGroup(),
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
    [ONYXKEYS.ONGOING_SESSION_DATA]: live && {
      id: LIVE,
      ongoing: true,
      start_time: 1,
      ...live,
    },
    [`${ONYXKEYS.COLLECTION.SHARED_SESSION}${LIVE}`]: shared,
  };
}

const render = () => renderHook(() => useGroupSessionStart(GROUP_ID)).result;

beforeEach(() => {
  jest.clearAllMocks();
  mockIsInFront = true;
  mockIsLeaving = false;
  mockSessions = {};
  mockPreferences = {};
  mockToLeave = undefined;
  mockedStart.mockResolvedValue(undefined);
  mockedBring.mockResolvedValue({outcomes: {}});
  jest.mocked(getCurrentSharedSessionId).mockReturnValue(undefined);
  // Not the account's: an automatic one can be behind the device.
  jest.spyOn(DateUtils, 'getCurrentTimezone').mockReturnValue('Asia/Tokyo');
  hold();
});

describe('with no session on', () => {
  it('starts one with the friends who are ticked', async () => {
    const result = render();
    expect(result.current).toMatchObject({
      kind: 'start',
      friendIDs: [KUBA, TERKA],
      isPrivate: false,
      isReady: true,
    });
    await act(async () => {
      expect(await result.current.submit([TERKA])).toBe('started');
    });
    expect(mockedStart).toHaveBeenCalledWith(
      {groupID: GROUP_ID, friendIDs: [TERKA], leaveSessionId: undefined},
      {uid: ME},
      'Asia/Tokyo',
      expect.any(Function),
    );
    expect(result.current.isSending).toBe(false);

    // Whether to go to the session is asked once it's there, not at the tap.
    const isStillInFront = mockedStart.mock.calls[0][3];
    expect(isStillInFront()).toBe(true);
    mockIsInFront = false;
    expect(isStillInFront()).toBe(false);
  });

  it('waits for the user sessions, as Home does', () => {
    mockSessions = undefined;
    expect(render().current.isReady).toBe(false);
  });

  it('says when a new session would be private', () => {
    mockPreferences = {
      default_session_visibility: CONST.SESSION.VISIBILITY.PRIVATE,
    };
    expect(render().current.isPrivate).toBe(true);
  });

  it('takes one the user is leaving for over', () => {
    hold({shared: true});
    mockIsLeaving = true;
    expect(render().current.kind).toBe('start');
  });
});

describe('with the user own session on', () => {
  it('brings the group into it', async () => {
    hold({visibility: CONST.SESSION.VISIBILITY.PRIVATE});
    mockToLeave = {sessionId: 'old', notice: 'You will leave it'};
    const result = render();
    expect(result.current).toMatchObject({
      kind: 'bring',
      isPrivate: true,
      leaveNotice: 'You will leave it',
    });
    await act(async () => {
      expect(await result.current.submit([KUBA])).toBe('brought');
    });
    expect(mockedBring).toHaveBeenCalledWith({
      groupID: GROUP_ID,
      sessionId: LIVE,
      friendIDs: [KUBA],
      leaveSessionId: 'old',
    });
  });

  it('offers only those who are not in it or invited', () => {
    hold(
      {shared: true},
      {
        admin_uid: ME,
        members: {[ME]: {status: 'active'}, [KUBA]: {status: 'invited'}},
      },
    );
    expect(render().current).toMatchObject({kind: 'bring', friendIDs: [TERKA]});
  });

  it('says when it is on the page but nobody was invited', async () => {
    hold({});
    mockedBring.mockResolvedValue({outcomes: {}, inviteError: 'unknown'});
    const result = render();
    await act(async () => {
      expect(await result.current.submit([KUBA])).toBe('not_invited');
    });
  });

  it('says why it failed', async () => {
    hold({});
    mockedBring.mockRejectedValue({kind: 'offline'});
    const result = render();
    await act(async () => {
      expect(await result.current.submit([])).toBe('failed');
    });
    expect(result.current).toMatchObject({
      errorKind: 'offline',
      isSending: false,
    });
  });

  it('asks again when the server knows of a session to leave', async () => {
    hold({});
    mockedBring.mockRejectedValue({kind: 'leave_current_required'});
    jest.mocked(getCurrentSharedSessionId).mockReturnValue('elsewhere');
    const result = render();
    await act(async () => {
      expect(await result.current.submit([])).toBe('failed');
    });
    expect(result.current.errorKind).toBeUndefined();
    expect(mockAskedToLeave).toHaveBeenLastCalledWith({
      exceptSessionId: LIVE,
      namedSessionId: 'elsewhere',
      isNeeded: true,
    });
  });
});

describe('in the session of somebody else', () => {
  it('opens it', async () => {
    hold({shared: true}, {admin_uid: KUBA, members: {}});
    const result = render();
    expect(result.current.kind).toBe('open');
    await act(async () => {
      expect(await result.current.submit([KUBA])).toBe('opened');
    });
    expect(DrinkingSession.navigateToOngoingSessionScreen).toHaveBeenCalled();
    expect(mockedBring).not.toHaveBeenCalled();
    expect(mockedStart).not.toHaveBeenCalled();
  });
});
