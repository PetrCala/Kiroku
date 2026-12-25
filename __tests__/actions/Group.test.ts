/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API module the action under test calls */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the server's answers and pushes would */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {KEYS_TO_PRESERVE} from '@userActions/App';
import * as Group from '@userActions/Group';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Response} from '@src/types/onyx';

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
}));

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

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
  isEnabled: jest.fn(() => true),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(),
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedIsEnabled = jest.mocked(FeatureFlags.isEnabled);

const ID = '-Ngroup00000000000ab';
const OTHER_ID = '-Ngroup00000000000cd';
const NOW = Date.UTC(2026, 11, 23, 12);

/**
 * The module remembers per user when it last read. A new user for every test
 * means that nothing carries over.
 */
let userCount = 0;
let me = '';

function signIn(uid: string | undefined): void {
  jest.mocked(getFirebaseAuth).mockReturnValue({
    currentUser: uid ? {uid} : null,
  } as unknown as ReturnType<typeof getFirebaseAuth>);
}

function httpsError(status: number, data?: Record<string, unknown>) {
  return new HttpsError({message: 'Nope', status: String(status), data});
}

/** What `GET /v1/groups` answers, applied to Onyx as the middleware does. */
async function answerList(ids: string[]): Promise<Response> {
  const onyxData: OnyxUpdate[] = [
    {
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.GROUP_LIST,
      value: {
        groups: Object.fromEntries(
          ids.map(id => [
            id,
            {
              name: id,
              icon: 'fox',
              role: 'member',
              friend_ids: {},
              has_session: false,
            },
          ]),
        ),
        invites: {},
      },
    },
  ];
  await Onyx.update(onyxData);
  return {onyxData};
}

function getOnyx(key: OnyxKey): Promise<unknown> {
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

const listReads = () =>
  mockedRequest.mock.calls.filter(
    ([command]) => command === READ_COMMANDS.OPEN_GROUP_LIST,
  ).length;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  // Not `resetAllMocks`, which takes the in-memory storage of Onyx away too.
  jest.clearAllMocks();
  mockedRequest.mockReset();
  await Onyx.clear();
  mockedIsEnabled.mockReturnValue(true);
  userCount += 1;
  me = `me-${userCount}`;
  signIn(me);
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  jest.mocked(Date.now).mockRestore();
});

describe('getGroupErrorKind', () => {
  it.each([
    [404, undefined, 'not_found'],
    [403, undefined, 'not_allowed'],
    [409, {reason: 'full'}, 'full'],
    [409, {reason: 'too_many_groups'}, 'too_many_groups'],
    [409, {reason: 'not_sharing'}, 'not_sharing'],
    [409, {reason: 'session_not_live'}, 'session_not_live'],
    [409, {code: 'leave_current_required'}, 'leave_current_required'],
    [409, {reason: 'something_new'}, 'conflict'],
    [409, undefined, 'conflict'],
    [429, undefined, 'rate_limited'],
    [400, undefined, 'invalid'],
    [400, {reason: 'name_language'}, 'profanity'],
    [400, {reason: 'name_invalid'}, 'invalid'],
    // From a server that doesn't send the reason yet.
    [400, {message: 'Name contains inappropriate language'}, 'profanity'],
    [500, undefined, 'unknown'],
  ])('reads %s with %j as %s', (status, data, kind) => {
    expect(Group.getGroupErrorKind(httpsError(status, data))).toBe(kind);
  });

  it('knows a request that never got an answer', () => {
    expect(
      Group.getGroupErrorKind(
        new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH}),
      ),
    ).toBe('offline');
  });

  it('says unknown for anything else', () => {
    expect(Group.getGroupErrorKind(new Error('boom'))).toBe('unknown');
    expect(Group.getGroupErrorKind(undefined)).toBe('unknown');
  });
});

describe('refreshGroupList', () => {
  it('asks for nothing with groups off, or signed out', async () => {
    mockedIsEnabled.mockReturnValue(false);
    await expect(Group.refreshGroupList()).resolves.toBe(false);
    mockedIsEnabled.mockReturnValue(true);
    signIn(undefined);
    await expect(Group.refreshGroupList()).resolves.toBe(false);
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('reads at most once a minute, whoever asks', async () => {
    mockedRequest.mockImplementation(() => answerList([ID]));
    await expect(Group.refreshGroupList()).resolves.toBe(true);
    await expect(Group.refreshGroupList()).resolves.toBe(true);
    expect(listReads()).toBe(1);

    jest.mocked(Date.now).mockReturnValue(NOW + 60_000);
    await Group.refreshGroupList();
    expect(listReads()).toBe(2);
  });

  it('shares a read that is on its way, and reads again for a forced one', async () => {
    mockedRequest.mockImplementation(() => answerList([ID]));
    await Promise.all([Group.refreshGroupList(), Group.refreshGroupList()]);
    expect(listReads()).toBe(1);
    await Group.refreshGroupList({isForced: true});
    expect(listReads()).toBe(2);
  });

  it('makes a forced one wait for the read on its way, then reads once more', async () => {
    let answerFirst = () => {};
    mockedRequest.mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          answerFirst = () => {
            answerList([ID]).then(resolve);
          };
        }),
    );
    mockedRequest.mockImplementation(() => answerList([]));
    const first = Group.refreshGroupList();
    const forced = Promise.all([
      Group.refreshGroupList({isForced: true}),
      Group.refreshGroupList({isForced: true}),
    ]);
    await Promise.resolve();
    expect(listReads()).toBe(1);

    answerFirst();
    await expect(first).resolves.toBe(true);
    await expect(forced).resolves.toEqual([true, true]);
    expect(listReads()).toBe(2);
    expect(await getOnyx(ONYXKEYS.GROUP_LIST)).toMatchObject({groups: {}});
  });

  it('asks nothing for somebody who signed out while waiting', async () => {
    let answerFirst = () => {};
    mockedRequest.mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          answerFirst = () => {
            answerList([ID]).then(resolve);
          };
        }),
    );
    const first = Group.refreshGroupList();
    const forced = Group.refreshGroupList({isForced: true});
    signIn('somebody-else');
    answerFirst();
    await expect(first).resolves.toBe(false);
    await expect(forced).resolves.toBe(false);
    expect(listReads()).toBe(1);
  });

  it('reads again at once for another user', async () => {
    mockedRequest.mockImplementation(() => answerList([ID]));
    await Group.refreshGroupList();
    signIn('somebody-else');
    await Group.refreshGroupList();
    expect(listReads()).toBe(2);
  });

  it('removes from the device every group that is not in the answer', async () => {
    await Onyx.multiSet({
      [`${ONYXKEYS.COLLECTION.GROUP}${ID}`]: {id: ID, name: 'Here'},
      [`${ONYXKEYS.COLLECTION.GROUP}${OTHER_ID}`]: {id: OTHER_ID, name: 'Gone'},
      [`${ONYXKEYS.COLLECTION.GROUP_FEED}${ID}`]: {items: {}},
      [`${ONYXKEYS.COLLECTION.GROUP_FEED}${OTHER_ID}`]: {items: {}},
      [`${ONYXKEYS.COLLECTION.GROUP_MONTHS}${ID}`]: {current: {}},
      [`${ONYXKEYS.COLLECTION.GROUP_MONTHS}${OTHER_ID}`]: {current: {}},
      [`${ONYXKEYS.COLLECTION.GROUP_STATISTICS}${ID}`]: {people: {}},
      [`${ONYXKEYS.COLLECTION.GROUP_STATISTICS}${OTHER_ID}`]: {people: {}},
    } as unknown as Parameters<typeof Onyx.multiSet>[0]);
    mockedRequest.mockImplementation(() => answerList([ID]));

    await Group.refreshGroupList();

    await Promise.all(
      [
        ONYXKEYS.COLLECTION.GROUP,
        ONYXKEYS.COLLECTION.GROUP_FEED,
        ONYXKEYS.COLLECTION.GROUP_MONTHS,
        ONYXKEYS.COLLECTION.GROUP_STATISTICS,
      ].map(async prefix => {
        expect(await getOnyx(`${prefix}${ID}` as OnyxKey)).toBeTruthy();
        expect(await getOnyx(`${prefix}${OTHER_ID}` as OnyxKey)).toBeFalsy();
      }),
    );
  });

  it('changes nothing when no answer came, and tries again the next time', async () => {
    await Onyx.set(`${ONYXKEYS.COLLECTION.GROUP}${ID}`, {
      id: ID,
      name: 'Here',
    });
    mockedRequest.mockResolvedValue(undefined);
    await expect(Group.refreshGroupList()).resolves.toBe(false);
    expect(
      await getOnyx(`${ONYXKEYS.COLLECTION.GROUP}${ID}` as OnyxKey),
    ).toBeTruthy();
    await Group.refreshGroupList();
    expect(listReads()).toBe(2);
  });

  it('asks again when the user got into a group meanwhile', async () => {
    mockedRequest.mockImplementationOnce(() => {
      Group.noteGroupEntered();
      return answerList([]);
    });
    mockedRequest.mockImplementationOnce(() => answerList([ID]));
    await Onyx.set(`${ONYXKEYS.COLLECTION.GROUP}${ID}`, {
      id: ID,
      name: 'New',
    });

    await Group.refreshGroupList();

    expect(listReads()).toBe(2);
    expect(
      await getOnyx(`${ONYXKEYS.COLLECTION.GROUP}${ID}` as OnyxKey),
    ).toBeTruthy();
  });
});

describe('a 404 about one group', () => {
  it('reads the list again and still tells the screen', async () => {
    const error = httpsError(404);
    mockedRequest.mockRejectedValueOnce(error);
    mockedRequest.mockImplementation(() => answerList([]));
    await Onyx.set(`${ONYXKEYS.COLLECTION.GROUP}${ID}`, {
      id: ID,
      name: 'Gone',
    });

    await expect(Group.openGroup(ID)).rejects.toBe(error);

    expect(listReads()).toBe(1);
    expect(
      await getOnyx(`${ONYXKEYS.COLLECTION.GROUP}${ID}` as OnyxKey),
    ).toBeFalsy();
  });

  it('keeps the group when the list still has it', async () => {
    mockedRequest.mockRejectedValueOnce(httpsError(404));
    mockedRequest.mockImplementation(() => answerList([ID]));
    await Onyx.set(`${ONYXKEYS.COLLECTION.GROUP}${ID}`, {
      id: ID,
      name: 'Here',
    });
    await expect(Group.updateGroup(ID, {name: 'x'})).rejects.toThrow();
    expect(
      await getOnyx(`${ONYXKEYS.COLLECTION.GROUP}${ID}` as OnyxKey),
    ).toBeTruthy();
  });

  it('leaves any other failure alone', async () => {
    mockedRequest.mockRejectedValueOnce(httpsError(403));
    await expect(Group.updateGroup(ID, {name: 'x'})).rejects.toThrow();
    expect(listReads()).toBe(0);
  });
});

describe('the month', () => {
  it('is fresh for ten minutes after a read, for the user who read it', async () => {
    mockedRequest.mockResolvedValue({});
    expect(Group.isGroupMonthsFresh(ID)).toBe(false);
    await Group.openGroupMonths(ID);
    expect(mockedRequest).toHaveBeenCalledWith(
      READ_COMMANDS.OPEN_GROUP_MONTHS,
      {
        groupID: ID,
      },
    );
    expect(Group.isGroupMonthsFresh(ID)).toBe(true);
    expect(Group.isGroupMonthsFresh(OTHER_ID)).toBe(false);

    signIn('somebody-else');
    expect(Group.isGroupMonthsFresh(ID)).toBe(false);
    signIn(me);
    jest.mocked(Date.now).mockReturnValue(NOW + 10 * 60_000);
    expect(Group.isGroupMonthsFresh(ID)).toBe(false);
  });

  it('is not fresh after a read that failed', async () => {
    mockedRequest.mockRejectedValue(httpsError(409, {reason: 'not_sharing'}));
    await expect(Group.openGroupMonths(ID)).rejects.toThrow();
    expect(Group.isGroupMonthsFresh(ID)).toBe(false);
  });
});

describe('the feed', () => {
  it('hands on the page the server names', async () => {
    const feedPage = {nextCursor: 'next', count: 2};
    mockedRequest.mockResolvedValue({feedPage});
    await expect(Group.fetchGroupFeedPage(ID, 'cursor')).resolves.toBe(
      feedPage,
    );
    expect(mockedRequest).toHaveBeenCalledWith(READ_COMMANDS.OPEN_GROUP_FEED, {
      groupID: ID,
      limit: CONST.SESSION_FEED_PAGE_SIZE,
      before: 'cursor',
    });
  });

  it('is undefined when the page did not come', async () => {
    mockedRequest.mockRejectedValue(httpsError(500));
    await expect(
      Group.fetchGroupFeedPage(ID, undefined),
    ).resolves.toBeUndefined();
  });
});

describe('the offer to compare', () => {
  const folded = () => getOnyx(ONYXKEYS.GROUP_MONTH_OFFERS_FOLDED);
  beforeEach(() => Onyx.set(ONYXKEYS.GROUP_MONTH_OFFERS_FOLDED, null));

  it('is put away for one group at a time', async () => {
    Group.foldGroupMonthOffer(ID);
    Group.foldGroupMonthOffer(OTHER_ID);
    expect(await folded()).toEqual({[ID]: true, [OTHER_ID]: true});
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('is put away by stopping, once the server has heard of it', async () => {
    mockedRequest.mockResolvedValueOnce({});
    await Group.setGroupCompare(ID, true);
    expect(await folded()).toBeUndefined();

    mockedRequest.mockRejectedValueOnce(httpsError(500));
    await expect(Group.setGroupCompare(ID, false)).rejects.toThrow();
    expect(await folded()).toBeUndefined();

    mockedRequest.mockResolvedValueOnce({});
    await Group.setGroupCompare(ID, false);
    expect(await folded()).toEqual({[ID]: true});
  });

  it('stays when the user chooses to share less, and not nothing', async () => {
    mockedRequest.mockResolvedValue({});
    await Group.setGroupCompare(ID, 'days');
    expect(await folded()).toBeUndefined();
  });

  it('is forgotten at sign-out', () => {
    expect(KEYS_TO_PRESERVE).not.toContain(ONYXKEYS.GROUP_MONTH_OFFERS_FOLDED);
  });
});

describe('changing a group', () => {
  it('sends the name tidied up, and only what changed', async () => {
    mockedRequest.mockResolvedValue({});
    await Group.updateGroup(ID, {name: '  Pivaři '});
    await Group.updateGroup(ID, {members_can_invite: false});
    expect(mockedRequest.mock.calls).toEqual([
      [
        SIDE_EFFECT_REQUEST_COMMANDS.UPDATE_GROUP,
        {groupID: ID, name: 'Pivaři'},
      ],
      [
        SIDE_EFFECT_REQUEST_COMMANDS.UPDATE_GROUP,
        {groupID: ID, members_can_invite: false},
      ],
    ]);
  });

  it('gives the code of the link, and fails without one', async () => {
    mockedRequest.mockResolvedValueOnce({
      groupCode: {code: 'k7qx2mabcd'},
    });
    await expect(Group.fetchGroupCode(ID)).resolves.toBe('k7qx2mabcd');
    mockedRequest.mockResolvedValueOnce({
      groupCode: {code: 'newcode234'},
    });
    await expect(Group.resetGroupCode(ID)).resolves.toBe('newcode234');
    mockedRequest.mockResolvedValueOnce({});
    await expect(Group.fetchGroupCode(ID)).rejects.toThrow();
  });

  it.each([
    [true, {share: true}],
    ['days', {share: true, statistics: 'days'}],
    ['amounts', {share: true, statistics: 'amounts'}],
    [false, {share: false}],
  ] as const)('sends %s as what the user shares', async (sharing, body) => {
    mockedRequest.mockResolvedValue({});
    await Group.setGroupCompare(ID, sharing);
    expect(mockedRequest.mock.calls).toEqual([
      [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_COMPARE, {groupID: ID, ...body}],
    ]);
  });

  it('sends what the user agreed to, and an empty description not at all', async () => {
    mockedRequest.mockResolvedValue({});
    await Group.setGroupCompare(ID, true);
    expect(mockedRequest).toHaveBeenLastCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_COMPARE,
      {groupID: ID, share: true},
    );
    await Group.reportGroup(ID, {
      reason: CONST.REPORT.REASON.HARASSMENT,
      description: '   ',
    });
    expect(mockedRequest).toHaveBeenLastCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.REPORT_GROUP,
      {groupID: ID, reason: CONST.REPORT.REASON.HARASSMENT},
    );
    await Group.deleteGroup(ID);
    expect(mockedRequest).toHaveBeenLastCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.DELETE_GROUP,
      {groupID: ID},
    );
  });
});
