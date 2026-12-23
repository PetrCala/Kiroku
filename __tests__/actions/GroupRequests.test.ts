/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * How often groups ask the server, and what the screens make of the answers
 * (docs/groups.md, 8.2 and 8.4).
 *
 * Runs on the real pipeline (hook -> action -> API -> middleware -> Onyx) with
 * only the HTTP layer stubbed: an answer is in Onyx a moment before the request
 * that brought it resolves, and that's where these went wrong.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import useGroup from '@hooks/useGroup';
import useGroupMonths from '@hooks/useGroupMonths';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS as COMMANDS,
} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import HttpUtils from '@libs/HttpUtils';
import type * as HttpUtilsModule from '@libs/HttpUtils';
import * as Group from '@userActions/Group';
import {leaveGroup} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {
  buildGroup,
  buildGroupListItem,
  buildGroupMonths,
  GROUP_ID,
  GROUP_KEY,
  GROUP_MONTHS_KEY,
} from '../utils/groupFixtures';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// What ends with a sign-out stays real.
const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => {
  const actual = jest.requireActual<typeof HttpUtilsModule>('@libs/HttpUtils');
  return {
    ...actual,
    __esModule: true,
    default: {
      ...actual.default,
      xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
        mockXhr(command, data) as Promise<unknown>,
    },
  };
});
// `HttpUtils` only signs out with it, and it brings the navigation along.
jest.mock('@userActions/Session', () => ({__esModule: true}));

let mockUserID = '';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: mockUserID}}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: mockUserID}}}),
}));
jest.mock('@libs/FeatureFlags', () => ({
  __esModule: true,
  isEnabled: () => true,
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
let mockComeToFront = () => {};
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: (callback: () => void) => {
    mockComeToFront = callback;
  },
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

const LIST = READ_COMMANDS.OPEN_GROUP_LIST;
const MONTHS = READ_COMMANDS.OPEN_GROUP_MONTHS;

const answer = (key?: OnyxKey, value?: unknown) => ({
  jsonCode: 200,
  onyxData: key ? [{onyxMethod: Onyx.METHOD.SET, key, value}] : [],
});
const listWith = (...groupIDs: string[]) =>
  answer(ONYXKEYS.GROUP_LIST, {
    groups: Object.fromEntries(
      groupIDs.map(groupID => [groupID, buildGroupListItem()]),
    ),
    invites: {},
  });
const groupAnswer = () => answer(GROUP_KEY, buildGroup({shares_month: true}));
const monthsAnswer = () => answer(GROUP_MONTHS_KEY, buildGroupMonths());
const refuse = (status: number) => () =>
  Promise.reject(new HttpsError({message: 'Nope', status: String(status)}));

type Answers = Partial<Record<string, () => unknown>>;
/** What the server says from now on, by command. Anything else is an empty 200. */
let answers: Answers = {};

/** Holds the next request back, and lets the test answer it. */
function hold(): {
  read: () => unknown;
  answerWith: (response: unknown) => void;
} {
  let answerWith: (response: unknown) => void = () => {};
  const promise = new Promise<unknown>(resolve => {
    answerWith = resolve;
  });
  return {read: () => promise, answerWith: response => answerWith(response)};
}

const asked = (command: string) =>
  mockXhr.mock.calls.filter(([sent]) => sent === command).length;

/** Lets every answer that's there get through to Onyx and the hooks. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop -- one turn of the loop at a time
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });

function stored(key: OnyxKey): Promise<unknown> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

async function signIn(): Promise<void> {
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
  });
  await settle();
}

let userCount = 0;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  // The module remembers per user when it last read.
  userCount += 1;
  mockUserID = `me-${userCount}`;
  answers = {
    [LIST]: () => listWith(GROUP_ID),
    [READ_COMMANDS.OPEN_GROUP]: groupAnswer,
    [MONTHS]: monthsAnswer,
  };
  mockXhr.mockReset();
  mockXhr.mockImplementation((command: string) =>
    Promise.resolve(answers[command]?.() ?? answer()),
  );
  await Onyx.clear();
  await signIn();
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** The device knows the group, and that the user compares their month in it. */
async function holdGroup(): Promise<void> {
  await Onyx.multiSet({
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
    [GROUP_KEY]: buildGroup({shares_month: true}),
  });
  await settle();
}

describe('the month', () => {
  it('is asked for once on a first visit, though its answer changes the screen', async () => {
    await holdGroup();
    const page = renderHook(() => useGroupMonths(GROUP_ID));
    const monthScreen = renderHook(() => useGroupMonths(GROUP_ID));
    await settle();
    expect(page.result.current.months?.current.days).toBe(22);
    expect(monthScreen.result.current.months?.current.days).toBe(22);
    expect(asked(MONTHS)).toBe(1);
  });

  it("is asked for again when somebody's row went away while it was on its way", async () => {
    await holdGroup();
    const first = hold();
    answers[MONTHS] = first.read;
    await Onyx.set(GROUP_MONTHS_KEY, buildGroupMonths());
    const {result} = renderHook(() => useGroupMonths(GROUP_ID));
    await settle();
    expect(asked(MONTHS)).toBe(1);

    await Onyx.set(GROUP_MONTHS_KEY, null);
    await settle();
    const now = buildGroupMonths();
    now.current.days = 23;
    answers[MONTHS] = () => answer(GROUP_MONTHS_KEY, now);
    first.answerWith(monthsAnswer());
    await settle();
    expect(asked(MONTHS)).toBe(2);
    expect(result.current.months?.current.days).toBe(23);
  });

  it('is asked for again when the same user signed out and in before it came', async () => {
    await holdGroup();
    const before = hold();
    answers[MONTHS] = before.read;
    const {unmount} = renderHook(() => useGroupMonths(GROUP_ID));
    await settle();
    expect(asked(MONTHS)).toBe(1);

    unmount();
    HttpUtils.cancelPendingRequests();
    await Onyx.clear();
    await signIn();
    answers[MONTHS] = monthsAnswer;
    await holdGroup();
    const {result} = renderHook(() => useGroupMonths(GROUP_ID));
    await settle();
    expect(asked(MONTHS)).toBe(2);
    expect(result.current.months?.current.days).toBe(22);

    // What comes for a login that's over has nothing for the store any more.
    before.answerWith(answer());
    await settle();
    expect(result.current.months?.current.days).toBe(22);
  });

  it('is asked for when the app comes back to the front, unless it is fresh', async () => {
    await holdGroup();
    renderHook(() => useGroupMonths(GROUP_ID));
    await settle();
    act(() => mockComeToFront());
    await settle();
    expect(asked(MONTHS)).toBe(1);

    const later = Date.now() + CONST.GROUP.MONTHS_REFRESH_INTERVAL;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    act(() => mockComeToFront());
    await settle();
    expect(asked(MONTHS)).toBe(2);
  });
});

describe('a 404', () => {
  const LEAVING = {
    leaving: [COMMANDS.LEAVE_GROUP, () => leaveGroup(GROUP_ID)],
    deleting: [COMMANDS.DELETE_GROUP, () => Group.deleteGroup(GROUP_ID)],
  } as const;

  it.each(['leaving', 'deleting'] as const)(
    'on %s is no failure when the group is off the list by now',
    async way => {
      const [command, run] = LEAVING[way];
      await holdGroup();
      answers[command] = refuse(404);
      answers[LIST] = () => listWith();
      await expect(run()).resolves.toBeUndefined();
      expect(asked(LIST)).toBe(1);
      expect(await stored(GROUP_KEY)).toBeFalsy();
    },
  );

  it.each(['leaving', 'deleting'] as const)(
    'on %s is one while the list still has the group',
    async way => {
      const [command, run] = LEAVING[way];
      await holdGroup();
      answers[command] = refuse(404);
      await expect(run()).rejects.toThrow();
      expect(asked(LIST)).toBe(1);
      expect(await stored(GROUP_KEY)).toBeTruthy();
    },
  );

  it('on reporting reads the list again, and is still said', async () => {
    await holdGroup();
    answers[COMMANDS.REPORT_GROUP] = refuse(404);
    answers[LIST] = () => listWith();
    await expect(
      Group.reportGroup(GROUP_ID, {reason: CONST.REPORT.REASON.OTHER}),
    ).rejects.toThrow();
    expect(asked(LIST)).toBe(1);
    expect(await stored(GROUP_KEY)).toBeFalsy();
  });

  it('is not settled by a list that was asked for before it', async () => {
    await holdGroup();
    const early = hold();
    answers[LIST] = early.read;
    const first = Group.refreshGroupList();
    await settle();

    // The user was taken out meanwhile, and two parts of the page hear of it.
    answers[READ_COMMANDS.OPEN_GROUP] = refuse(404);
    answers[MONTHS] = refuse(404);
    const refused = Promise.allSettled([
      Group.openGroup(GROUP_ID),
      Group.openGroupMonths(GROUP_ID),
    ]);
    await settle();
    expect(asked(LIST)).toBe(1);
    answers[LIST] = () => listWith();
    early.answerWith(listWith(GROUP_ID));

    await expect(first).resolves.toBe(true);
    expect((await refused).map(({status}) => status)).toEqual([
      'rejected',
      'rejected',
    ]);
    // One more read for both of them.
    expect(asked(LIST)).toBe(2);
    expect(await stored(GROUP_KEY)).toBeFalsy();
  });
});

describe('the list', () => {
  it('is read again for the same user after signing out took it away', async () => {
    await expect(Group.refreshGroupList()).resolves.toBe(true);
    await expect(Group.refreshGroupList()).resolves.toBe(true);
    expect(asked(LIST)).toBe(1);

    await Onyx.clear();
    await expect(Group.refreshGroupList()).resolves.toBe(true);
    expect(asked(LIST)).toBe(2);
    expect(await stored(ONYXKEYS.GROUP_LIST)).toMatchObject({
      groups: {[GROUP_ID]: {}},
    });
  });
});

describe("a group that's there while the list is not", () => {
  it('did not load, and is shown once the list comes', async () => {
    answers[LIST] = refuse(500);
    const {result} = renderHook(() => useGroup(GROUP_ID));
    await settle();
    expect(result.current).toMatchObject({
      status: 'failed',
      errorKind: 'unknown',
    });

    answers[LIST] = () => listWith(GROUP_ID);
    await act(() => result.current.refresh());
    await settle();
    expect(result.current).toMatchObject({
      status: 'ready',
      errorKind: undefined,
    });
  });

  it("is gone when the list came and doesn't have it", async () => {
    answers[LIST] = () => listWith();
    const {result} = renderHook(() => useGroup(GROUP_ID));
    await settle();
    expect(result.current.status).toBe('gone');
  });
});
