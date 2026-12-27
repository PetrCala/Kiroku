/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds and is sent */

/**
 * The others in a link with their running numbers: in what order, what a push
 * does to them, how old they are said to be, and when the device asks for them.
 * With the real Onyx, because what a merge leaves behind is half of it.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useJoinedRows from '@hooks/useJoinedRows';
import type {JoinedRow} from '@hooks/useJoinedRows';
import useOpenJoinedEntries from '@hooks/useOpenJoinedEntries';
import {readOnce} from '@libs/JoinedEntriesReads';
import {getFeedItemId} from '@libs/SessionFeed';
import {openJoinedEntries} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedEntries, JoinedSession} from '@src/types/onyx';

const ME = 'me';
const ANN = 'ann';
const BOB = 'bob';
const CAT = 'cat';
const DAN = 'dan';
const LINK = '-Link';
const MINUTE = 60_000;
const START = 1_700_000_000_000;
const NOW = START + 180 * MINUTE;
const LINK_KEY = `${ONYXKEYS.COLLECTION.JOINED_SESSION}${LINK}` as const;
const ENTRIES_KEY = `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${LINK}` as const;

let mockIsEnabled = true;
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));

let mockFriends: Record<string, boolean> = {};
let mockBlocked: Record<string, boolean> | undefined;
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: mockFriends, blocked: mockBlocked}),
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));

const mockTranslate = (key: string) => key;
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));

let mockIsOnScreen = true;
jest.mock('@hooks/useIsOnScreen', () => ({
  __esModule: true,
  default: () => mockIsOnScreen,
}));

let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));

jest.mock('@userActions/JoinedSession', () => ({
  openJoinedEntries: jest.fn(),
}));

const settle = () =>
  act(
    () =>
      new Promise<void>(resolve => {
        setTimeout(resolve, 20);
      }),
  );

type Wire = {
  items: Record<string, unknown>;
  others?: JoinedEntries['others'];
};

const drink = (ts: number) => ({ts, key: 'beer', count: 1});

/** One person's session as a read and a push have it. */
function wire(
  owner: string,
  start: number | undefined,
  session: Record<string, unknown> = {},
): Record<string, unknown> {
  const sessionId = `${owner}s`;
  return {
    [getFeedItemId(owner, sessionId)]: {
      owner_uid: owner,
      session_id: sessionId,
      joined_id: LINK,
      session: {
        schema_version: CONST.SESSION.SCHEMA_VERSION,
        start_time: start,
        ongoing: true,
        ...session,
      },
    },
  };
}

/** The fields a push names although the session hasn't got them. */
const ABSENT = {
  name: null,
  caption: null,
  end_time: null,
  timezone: null,
  type: null,
  blackout: null,
  drinks: null,
};

/** What the server would answer a read with. */
let onServer: Wire = {items: {}};
let serverTime = NOW;

/** The link as it is stored here, with everybody in it still out. */
function link(...people: string[]): JoinedSession {
  return {
    id: LINK,
    members: Object.fromEntries(
      [ME, ...people].map((userID, index) => [
        userID,
        {status: 'active', session_id: `${userID}s`, joined_at: index + 1},
      ]),
    ),
    member_profiles: Object.fromEntries(
      [ME, ...people].map(userID => [
        userID,
        {display_name: userID.toUpperCase(), photo_url: ''},
      ]),
    ),
  };
}

const push = (entries: Record<string, unknown>) =>
  Onyx.update([
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ENTRIES_KEY,
      value: {as_of: serverTime, ...entries},
    },
  ]);

const end = (userID: string, at: number) =>
  Onyx.merge(LINK_KEY, {members: {[userID]: {ended_at: at}}});

/** Both what tells the hooks, and what tells the record of the reads. */
async function setOffline(isOffline: boolean) {
  mockIsOffline = isOffline;
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
}

/** The live screen: it asks, and the rows are somewhere on it. */
async function open(joinedID: string | undefined = LINK) {
  const view = renderHook(() => {
    useOpenJoinedEntries(joinedID);
    return useJoinedRows(joinedID);
  });
  await settle();
  return {
    ...view,
    rows: () => view.result.current.rows,
    asOf: () => view.result.current.asOf,
    row: (userID: string): JoinedRow | undefined =>
      view.result.current.rows.find(row => row.userID === userID),
    again: async () => {
      view.rerender(undefined);
      await settle();
    },
  };
}

type View = Awaited<ReturnType<typeof open>>;

/** Who's there, with a * for a number: "ann*". */
const order = (view: View) =>
  view.rows().map(({userID, item}) => `${userID}${item ? '*' : ''}`);

const drinksOf = (view: View, userID: string) =>
  Object.keys(view.row(userID)?.item?.session.entries ?? {});

const askedTimes = () => jest.mocked(openJoinedEntries).mock.calls.length;

beforeAll(() => Onyx.init({keys: ONYXKEYS}));
beforeEach(async () => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockIsOnScreen = true;
  mockFriends = {[ANN]: true, [BOB]: true, [CAT]: true, [DAN]: true};
  mockBlocked = undefined;
  serverTime = NOW;
  onServer = {items: {}};
  // Forgets every read of the test before.
  await setOffline(true);
  await settle();
  await Onyx.clear();
  await setOffline(false);
  await settle();
  jest.mocked(openJoinedEntries).mockImplementation(joinedID =>
    readOnce(joinedID, async () => {
      await Onyx.set(ENTRIES_KEY, {as_of: serverTime, ...onServer} as never);
      return {kind: 'ok'};
    }),
  );
});

describe('who is on the rows', () => {
  it('lists the ones still out first, each lot by start, never by units', async () => {
    await Onyx.set(LINK_KEY, link(DAN, CAT, BOB, ANN, 'kim', 'lee'));
    await end(ANN, NOW);
    await end('kim', NOW);
    await end(DAN, NOW - MINUTE);
    onServer = {
      items: {
        ...wire(ME, START),
        ...wire(ANN, START, {ongoing: false}),
        ...wire(BOB, START + 2 * MINUTE, {
          entries: {a: drink(START), b: drink(START), c: drink(START)},
        }),
        ...wire(CAT, START + MINUTE, {entries: {d: drink(START)}}),
        ...wire(DAN, START + 3 * MINUTE, {ongoing: false}),
      },
      others: {
        kim: {display_name: 'KIM', photo_url: ''},
        lee: {display_name: 'LEE', photo_url: ''},
      },
    };
    const view = await open();
    expect(order(view)).toEqual(['cat*', 'bob*', 'lee', 'ann*', 'dan*', 'kim']);
    expect(view.row(ANN)).toMatchObject({
      name: 'ANN',
      isLive: false,
      endedAt: NOW,
      item: {ownerID: ANN, sessionId: 'anns', isOwn: false, joinedID: LINK},
    });
    expect(view.row(CAT)).not.toHaveProperty('endedAt');
    expect(view.row('lee')).toEqual({userID: 'lee', name: 'LEE', isLive: true});
  });

  it('has names and photos from the link, and a word for no name', async () => {
    await Onyx.set(LINK_KEY, {
      ...link(ANN, BOB),
      member_profiles: {
        [ANN]: {display_name: 'Ann', photo_url: 'https://photo'},
        [BOB]: {display_name: ' ', photo_url: ''},
      },
    });
    const view = await open();
    expect(view.rows()).toEqual([
      {userID: ANN, name: 'Ann', photoURL: 'https://photo', isLive: true},
      {userID: BOB, name: 'common.unknown', isLive: true},
    ]);
  });

  it('shows no number of somebody unfriended or blocked since', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    onServer = {items: {...wire(ANN, START), ...wire(BOB, START)}};
    mockFriends = {[BOB]: true};
    expect(order(await open())).toEqual(['bob*', 'ann']);
    mockFriends = {[ANN]: true, [BOB]: true};
    mockBlocked = {[BOB]: true};
    expect(order(await open())).toEqual(['ann*', 'bob']);
  });

  it('takes nobody for another session of theirs, nor half a session', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB, CAT));
    await Onyx.merge(LINK_KEY, {members: {[ANN]: {session_id: 'another'}}});
    onServer = {
      items: {
        ...wire(ANN, START),
        ...wire(BOB, undefined),
        ...wire(CAT, START),
      },
    };
    const view = await open();
    expect(order(view)).toEqual(['cat*', 'ann', 'bob']);
    await push({items: {[getFeedItemId(CAT, 'cats')]: {owner_uid: null}}});
    await settle();
    expect(order(view)).toEqual(['ann', 'bob', 'cat']);
  });
});

describe('what a push does', () => {
  it('shows a new drink, and takes a removed one away', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    onServer = {
      items: {
        ...wire(ANN, START, {entries: {a: drink(START)}}),
        ...wire(BOB, START + MINUTE, {entries: {b: drink(START)}}),
      },
    };
    const view = await open();
    const bobs = view.row(BOB)?.item?.session;

    await push({
      items: wire(ANN, START, {
        ...ABSENT,
        entries: {a: drink(START), c: drink(NOW)},
      }),
      others: {[ANN]: null},
    });
    await settle();
    expect(drinksOf(view, ANN)).toEqual(['a', 'c']);
    // Nobody else's changed, so nobody else's has to be drawn again.
    expect(view.row(BOB)?.item?.session).toBe(bobs);

    await push({
      items: wire(ANN, START, {
        ...ABSENT,
        entries: {a: null, c: drink(NOW)},
      }),
      others: {[ANN]: null},
    });
    await settle();
    expect(drinksOf(view, ANN)).toEqual(['c']);
    await push({
      items: wire(ANN, START, {...ABSENT, entries: null}),
      others: {[ANN]: null},
    });
    await settle();
    expect(drinksOf(view, ANN)).toEqual([]);
    expect(order(view)).toEqual(['ann*', 'bob*']);
    expect(view.asOf()).toBeUndefined();
    expect(askedTimes()).toBe(1);
  });

  it('puts somebody who ends under those who are still out', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    onServer = {items: {...wire(ANN, START), ...wire(BOB, START + MINUTE)}};
    const view = await open();
    expect(order(view)).toEqual(['ann*', 'bob*']);
    await end(ANN, NOW);
    await push({
      items: wire(ANN, START, {...ABSENT, ongoing: false, end_time: NOW}),
      others: {[ANN]: null},
    });
    await settle();
    expect(order(view)).toEqual(['bob*', 'ann*']);
    expect(view.row(ANN)).toMatchObject({
      isLive: false,
      endedAt: NOW,
      item: {session: {ongoing: false, end_time: NOW}},
    });
    expect(askedTimes()).toBe(1);
  });

  it('keeps only the name of somebody who turns private, until they turn back', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    onServer = {items: {...wire(ANN, START), ...wire(BOB, START + MINUTE)}};
    const view = await open();
    await push({
      items: {[getFeedItemId(ANN, 'anns')]: null},
      others: {[ANN]: {display_name: 'ANN', photo_url: ''}},
    });
    await settle();
    expect(order(view)).toEqual(['bob*', 'ann']);
    expect(view.row(ANN)).toEqual({userID: ANN, name: 'ANN', isLive: true});

    await push({
      items: wire(ANN, START, {...ABSENT, entries: {a: drink(START)}}),
      others: {[ANN]: null},
    });
    await settle();
    expect(order(view)).toEqual(['ann*', 'bob*']);
    expect(drinksOf(view, ANN)).toEqual(['a']);
  });

  it('is enough for one person before anything was read', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    let answer = () => {};
    jest.mocked(openJoinedEntries).mockImplementation(joinedID =>
      readOnce(joinedID, async () => {
        await new Promise<void>(resolve => {
          answer = resolve;
        });
        await Onyx.set(ENTRIES_KEY, {as_of: NOW, ...onServer} as never);
        return {kind: 'ok'};
      }),
    );
    const view = await open();
    expect(order(view)).toEqual(['ann', 'bob']);
    expect(view.asOf()).toBeUndefined();

    serverTime = NOW - MINUTE;
    await push({
      items: wire(BOB, START, {
        ...ABSENT,
        entries: {a: drink(START), gone: null},
      }),
      others: {[BOB]: null},
    });
    await settle();
    expect(order(view)).toEqual(['bob*', 'ann']);
    expect(view.asOf()).toBe(NOW - MINUTE);
    // No field that isn't there is left behind as null.
    expect(JSON.stringify(view.rows())).not.toContain('null');

    onServer = {items: {...wire(ANN, START), ...wire(BOB, START + MINUTE)}};
    answer();
    await settle();
    expect(order(view)).toEqual(['ann*', 'bob*']);
    expect(view.asOf()).toBeUndefined();
  });
});

describe('how old the numbers are', () => {
  beforeEach(async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    onServer = {items: wire(ANN, START, {entries: {a: drink(START)}})};
  });

  it('says so offline, and until the first read after it', async () => {
    const view = await open();
    expect(view.asOf()).toBeUndefined();

    await setOffline(true);
    await view.again();
    expect(view.asOf()).toBe(NOW);
    expect(drinksOf(view, ANN)).toEqual(['a']);

    // Back, but the server doesn't answer.
    jest
      .mocked(openJoinedEntries)
      .mockImplementationOnce(joinedID =>
        readOnce(joinedID, () => Promise.resolve({kind: 'unknown' as const})),
      );
    await setOffline(false);
    await view.again();
    expect(askedTimes()).toBe(2);
    expect(view.asOf()).toBe(NOW);

    // The next time they look it does.
    serverTime = NOW + 5 * MINUTE;
    onServer = {items: wire(ANN, START, {entries: {b: drink(START)}})};
    mockIsOnScreen = false;
    await view.again();
    mockIsOnScreen = true;
    await view.again();
    expect(askedTimes()).toBe(3);
    expect(view.asOf()).toBeUndefined();
    expect(drinksOf(view, ANN)).toEqual(['b']);
  });

  it('says so of what an earlier run of the app left here', async () => {
    await setOffline(true);
    await Onyx.set(ENTRIES_KEY, {as_of: START, ...onServer} as never);
    const view = await open();
    expect(order(view)).toEqual(['ann*']);
    expect(view.asOf()).toBe(START);
    expect(openJoinedEntries).not.toHaveBeenCalled();
  });

  it('shows no number whose age nobody knows', async () => {
    await setOffline(true);
    await Onyx.set(ENTRIES_KEY, onServer as never);
    const view = await open();
    expect(order(view)).toEqual(['ann']);
    expect(view.asOf()).toBeUndefined();
    await setOffline(false);
    await view.again();
    expect(order(view)).toEqual(['ann*']);
  });

  it("doesn't count a read that was out when the connection went", async () => {
    let answer = () => {};
    jest.mocked(openJoinedEntries).mockImplementationOnce(joinedID =>
      readOnce(joinedID, async () => {
        await new Promise<void>(resolve => {
          answer = resolve;
        });
        await Onyx.set(ENTRIES_KEY, {as_of: START, ...onServer} as never);
        return {kind: 'ok'};
      }),
    );
    const view = await open();
    await setOffline(true);
    await view.again();
    answer();
    await settle();
    expect(view.asOf()).toBe(START);
    await setOffline(false);
    await view.again();
    expect(askedTimes()).toBe(2);
    expect(view.asOf()).toBeUndefined();
  });
});

describe('when the live screen asks', () => {
  it('asks when it comes into view, and once for everything on it', async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    mockIsOnScreen = false;
    const view = await open();
    // Rows that come later, in a sheet, find what the screen has.
    renderHook(() => useJoinedRows(LINK));
    expect(askedTimes()).toBe(0);
    mockIsOnScreen = true;
    await view.again();
    await view.again();
    expect(jest.mocked(openJoinedEntries).mock.calls).toEqual([[LINK]]);
    renderHook(() => useJoinedRows(LINK));
    await settle();
    expect(askedTimes()).toBe(1);
  });

  it('asks again when somebody joins, and for nothing else in the link', async () => {
    // The link itself gets here after the screen has asked.
    const view = await open();
    expect(askedTimes()).toBe(1);
    await Onyx.set(LINK_KEY, link(ANN));
    await settle();
    expect(askedTimes()).toBe(1);

    await Onyx.merge(LINK_KEY, {
      members: {
        [BOB]: {status: 'invited', invited_by: ANN, invited_at: NOW},
      },
    });
    await settle();
    expect(askedTimes()).toBe(1);
    await Onyx.merge(LINK_KEY, {
      members: {[BOB]: {status: 'active', session_id: 'bobs', joined_at: NOW}},
    });
    await settle();
    expect(askedTimes()).toBe(2);
    await end(ANN, NOW);
    await Onyx.merge(LINK_KEY, {members: {[BOB]: null}});
    await settle();
    expect(order(view)).toEqual(['ann']);
    expect(askedTimes()).toBe(2);
  });

  it('asks nothing and has nobody with joined sessions off, or for no link', async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    await Onyx.set(ENTRIES_KEY, {
      as_of: NOW,
      items: wire(ANN, START),
    } as never);
    expect((await open('')).result.current).toEqual({rows: []});
    mockIsEnabled = false;
    const view = await open();
    expect(view.result.current).toEqual({rows: []});
    await setOffline(true);
    await view.again();
    await setOffline(false);
    await view.again();
    await Onyx.merge(LINK_KEY, link(ANN, BOB));
    await settle();
    expect(view.result.current).toEqual({rows: []});
    expect(openJoinedEntries).not.toHaveBeenCalled();
  });
});
