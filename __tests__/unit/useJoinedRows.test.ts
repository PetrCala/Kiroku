/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds and is sent */

/**
 * The others in a link with their running numbers: in what order, what a push
 * does to them, how old they are said to be, and when the device asks for them.
 * With the real Onyx, because what a merge leaves behind is half of it.
 */
import {act, renderHook} from '@testing-library/react-native';
import {AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import useJoinedRows from '@hooks/useJoinedRows';
import type {JoinedRow} from '@hooks/useJoinedRows';
import useOpenJoinedEntries from '@hooks/useOpenJoinedEntries';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import {getFeedItemId} from '@libs/SessionFeed';
import {openJoinedEntries} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedEntries, JoinedSession} from '@src/types/onyx';
import settleTurns from '../utils/settleTurns';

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

/** What `OnyxUpdates` does with a push. */
async function push(entries: Record<string, unknown>) {
  const updates = [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ENTRIES_KEY,
      value: {as_of: serverTime, ...entries},
    },
  ] as unknown as OnyxUpdate[];
  await Onyx.update(JoinedEntriesReads.withoutPushedAge(updates));
  JoinedEntriesReads.notePush(updates);
}

const end = (userID: string, at: number) =>
  Onyx.merge(LINK_KEY, {members: {[userID]: {ended_at: at}}});

/** Both what tells the hooks, and what tells the record of the reads. */
async function setOffline(isOffline: boolean) {
  mockIsOffline = isOffline;
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
}

const {emitCurrentTestState} = AppState as typeof AppState & {
  emitCurrentTestState: (state: AppStateStatus) => void;
};
/** The phone is locked, or the user goes to another app. */
function setInBackground(isInBackground: boolean) {
  mockIsOnScreen = !isInBackground;
  act(() =>
    (isInBackground ? ['inactive', 'background'] : ['active']).forEach(state =>
      emitCurrentTestState(state as AppStateStatus),
    ),
  );
}

/** Make the next reads wait. Each call of what it returns answers one. */
function holdReads() {
  const waiting: Array<(kind: 'ok' | 'unknown') => void> = [];
  jest.mocked(openJoinedEntries).mockImplementation(joinedID =>
    JoinedEntriesReads.readOnce(joinedID, async () => {
      const kind = await new Promise<'ok' | 'unknown'>(resolve => {
        waiting.push(resolve);
      });
      if (kind === 'ok') {
        await Onyx.set(ENTRIES_KEY, {as_of: serverTime, ...onServer} as never);
      }
      return {kind};
    }),
  );
  return async (kind: 'ok' | 'unknown' = 'ok') => {
    waiting.shift()?.(kind);
    await settleTurns();
  };
}

/** The live screen: it asks, and the rows are somewhere on it. */
async function open(joinedID: string | undefined = LINK) {
  const view = renderHook(() => {
    useOpenJoinedEntries(joinedID);
    return useJoinedRows(joinedID);
  });
  await settleTurns();
  return {
    ...view,
    rows: () => view.result.current.rows,
    asOf: () => view.result.current.asOf,
    statedAsOf: () => view.result.current.statedAsOf,
    row: (userID: string): JoinedRow | undefined =>
      view.result.current.rows.find(row => row.userID === userID),
    again: async () => {
      view.rerender(undefined);
      await settleTurns();
    },
  };
}

type View = Awaited<ReturnType<typeof open>>;

/** What's known of somebody's session: that it's here, or that it's hidden. */
function getMark({item, isHidden}: JoinedRow): string {
  if (item) {
    return '*';
  }
  return isHidden ? '' : '?';
}

/**
 * Who's there, with a * for a number: "ann*". "ann" alone can't be seen, and
 * "ann?" isn't known yet.
 */
const order = (view: View) =>
  view.rows().map(row => `${row.userID}${getMark(row)}`);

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
  await settleTurns();
  await Onyx.clear();
  await setOffline(false);
  await settleTurns();
  jest.mocked(openJoinedEntries).mockImplementation(joinedID =>
    JoinedEntriesReads.readOnce(joinedID, async () => {
      await Onyx.set(ENTRIES_KEY, {as_of: serverTime, ...onServer} as never);
      return {kind: 'ok'};
    }),
  );
});

describe('who is on the rows', () => {
  it('lists the ones still out first, each lot as they joined, never by units', async () => {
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
    expect(order(view)).toEqual(['cat*', 'bob*', 'lee', 'dan*', 'ann*', 'kim']);
    expect(view.row(ANN)).toMatchObject({
      name: 'ANN',
      isLive: false,
      endedAt: NOW,
      item: {ownerID: ANN, sessionId: 'anns', isOwn: false},
    });
    expect(view.row(CAT)).not.toHaveProperty('endedAt');
    expect(view.row('lee')).toEqual({
      userID: 'lee',
      name: 'LEE',
      isLive: true,
      isHidden: true,
    });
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
      {
        userID: ANN,
        name: 'Ann',
        photoURL: 'https://photo',
        isLive: true,
        isHidden: false,
      },
      {userID: BOB, name: 'common.unknown', isLive: true, isHidden: false},
    ]);
  });

  it('shows no number of somebody unfriended or blocked since', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    onServer = {items: {...wire(ANN, START), ...wire(BOB, START)}};
    mockFriends = {[BOB]: true};
    expect(order(await open())).toEqual(['ann', 'bob*']);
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
    expect(order(view)).toEqual(['ann?', 'bob?', 'cat*']);
    await push({items: {[getFeedItemId(CAT, 'cats')]: {owner_uid: null}}});
    await settleTurns();
    expect(order(view)).toEqual(['ann?', 'bob?', 'cat?']);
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
    await settleTurns();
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
    await settleTurns();
    expect(drinksOf(view, ANN)).toEqual(['c']);
    await push({
      items: wire(ANN, START, {...ABSENT, entries: null}),
      others: {[ANN]: null},
    });
    await settleTurns();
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
    await settleTurns();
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
    await settleTurns();
    expect(order(view)).toEqual(['ann', 'bob*']);
    expect(view.row(ANN)).toEqual({
      userID: ANN,
      name: 'ANN',
      isLive: true,
      isHidden: true,
    });

    await push({
      items: wire(ANN, START, {...ABSENT, entries: {a: drink(START)}}),
      others: {[ANN]: null},
    });
    await settleTurns();
    expect(order(view)).toEqual(['ann*', 'bob*']);
    expect(drinksOf(view, ANN)).toEqual(['a']);
  });

  it('is no number yet before anything was read', async () => {
    // Kim isn't a friend, so there can't be one.
    await Onyx.set(LINK_KEY, link(ANN, BOB, 'kim'));
    const answer = holdReads();
    const view = await open();
    expect(order(view)).toEqual(['ann?', 'bob?', 'kim']);

    await push({
      items: wire(BOB, START, {
        ...ABSENT,
        entries: {a: drink(START), gone: null},
      }),
      others: {[BOB]: null},
    });
    await settleTurns();
    // Nobody could say how old it is once the read has failed.
    expect(order(view)).toEqual(['ann?', 'bob?', 'kim']);
    expect(view.asOf()).toBeNull();

    // Bob started first. Nobody changes places for that.
    onServer = {items: {...wire(ANN, START + MINUTE), ...wire(BOB, START)}};
    await answer();
    expect(order(view)).toEqual(['ann*', 'bob*', 'kim']);
    expect(view.asOf()).toBeUndefined();
    expect(askedTimes()).toBe(1);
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
        JoinedEntriesReads.readOnce(joinedID, () =>
          Promise.resolve({kind: 'unknown' as const}),
        ),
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
    expect(order(view)).toEqual(['ann?']);
    expect(view.asOf()).toBeNull();
    await setOffline(false);
    await view.again();
    expect(order(view)).toEqual(['ann*']);
  });

  it("doesn't count a read that was out when the connection went", async () => {
    let answer = () => {};
    jest.mocked(openJoinedEntries).mockImplementationOnce(joinedID =>
      JoinedEntriesReads.readOnce(joinedID, async () => {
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
    await settleTurns();
    expect(view.asOf()).toBe(START);
    await setOffline(false);
    await view.again();
    expect(askedTimes()).toBe(2);
    expect(view.asOf()).toBeUndefined();
  });

  it('ends with the app in the background, for every link', async () => {
    const view = await open();
    renderHook(() => useOpenJoinedEntries('-Another'));
    await settleTurns();
    expect(view.asOf()).toBeUndefined();
    expect(JoinedEntriesReads.isCurrent('-Another')).toBe(true);

    const answer = holdReads();
    const asked = askedTimes();
    setInBackground(true);
    await view.again();
    // Before the user is back, so not one frame of them passes for new.
    expect(view.asOf()).toBe(NOW);
    expect(JoinedEntriesReads.isCurrent('-Another')).toBe(false);

    setInBackground(false);
    await view.again();
    expect(askedTimes()).toBe(asked + 1);
    expect([view.asOf(), view.statedAsOf()]).toEqual([NOW, undefined]);
    serverTime = NOW + 5 * MINUTE;
    await answer();
    expect(view.asOf()).toBeUndefined();
  });

  it('stays through what only covers the app for a moment', async () => {
    const view = await open();
    act(() => emitCurrentTestState('inactive'));
    act(() => emitCurrentTestState('active'));
    expect(view.asOf()).toBeUndefined();
  });

  it("doesn't count a read that was out when the app left", async () => {
    const answer = holdReads();
    const view = await open();
    setInBackground(true);
    await view.again();
    serverTime = START;
    await answer();
    expect(view.asOf()).toBe(START);
    setInBackground(false);
    await view.again();
    expect(askedTimes()).toBe(2);
    expect(view.asOf()).toBe(START);
    await answer();
    expect(view.asOf()).toBeUndefined();
  });
});

describe('a push while the numbers are old', () => {
  const news = (userID: string, entries: string[]) => ({
    items: wire(userID, START, {
      ...ABSENT,
      entries: Object.fromEntries(entries.map(id => [id, drink(START)])),
    }),
    others: {[userID]: null},
  });

  /** The live screen after a read that failed, with the next ones held. */
  async function openAfterFailure() {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    await Onyx.set(ENTRIES_KEY, {
      as_of: NOW,
      items: {...wire(ANN, START), ...wire(BOB, START + MINUTE)},
    } as never);
    const answer = holdReads();
    const view = await open();
    await answer('unknown');
    expect(view.statedAsOf()).toBe(NOW);
    serverTime = NOW + 30 * MINUTE;
    return {view, answer};
  }

  it("doesn't make the others' look newer, and asks for them", async () => {
    const {view, answer} = await openAfterFailure();
    await push(news(BOB, ['b']));
    await settleTurns();
    expect(drinksOf(view, BOB)).toEqual(['b']);
    // It says nothing of Ann.
    expect([view.asOf(), view.statedAsOf()]).toEqual([NOW, NOW]);
    expect(askedTimes()).toBe(2);

    onServer = {
      items: {...wire(ANN, START, {name: 'Pub'}), ...wire(BOB, START)},
    };
    await answer();
    expect(view.asOf()).toBeUndefined();
    expect(view.row(ANN)?.item?.session.name).toBe('Pub');
    await push(news(BOB, ['b', 'c']));
    await settleTurns();
    expect(askedTimes()).toBe(2);
  });

  it('asks once at a time, and not again by itself when that fails', async () => {
    const {view, answer} = await openAfterFailure();
    await push(news(BOB, ['b']));
    await push(news(BOB, ['b', 'c']));
    await push(news(ANN, ['a']));
    await settleTurns();
    expect(askedTimes()).toBe(2);
    await answer('unknown');
    expect(askedTimes()).toBe(2);
    expect(view.statedAsOf()).toBe(NOW);
    await push(news(ANN, ['a', 'd']));
    await settleTurns();
    expect(askedTimes()).toBe(3);
  });

  it('asks for nothing while nobody is looking', async () => {
    const {view} = await openAfterFailure();
    mockIsOnScreen = false;
    await view.again();
    await push(news(BOB, ['b']));
    await settleTurns();
    expect(askedTimes()).toBe(1);
    view.unmount();
    await push(news(BOB, ['b', 'c']));
    expect(askedTimes()).toBe(1);
  });
});

describe('when the live screen asks', () => {
  it('asks only while its tab is in sight, each time it comes there', async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    let isInSight = false;
    const {rerender} = renderHook(() =>
      useOpenJoinedEntries(isInSight ? LINK : undefined),
    );
    const turnTo = async (isTab: boolean) => {
      isInSight = isTab;
      rerender(undefined);
      await settleTurns();
    };
    await settleTurns();
    // Neither on the Add tab nor for somebody who joins meanwhile
    await Onyx.merge(LINK_KEY, link(ANN, BOB));
    await turnTo(false);
    expect(askedTimes()).toBe(0);
    await turnTo(true);
    expect(jest.mocked(openJoinedEntries).mock.calls).toEqual([[LINK]]);

    await turnTo(false);
    await Onyx.merge(LINK_KEY, link(ANN, BOB, CAT));
    setInBackground(true);
    await turnTo(false);
    setInBackground(false);
    await turnTo(false);
    await push({items: wire(ANN, START), others: {[ANN]: null}});
    await settleTurns();
    expect(askedTimes()).toBe(1);
    await turnTo(true);
    // One read has whoever came meanwhile, too.
    expect(askedTimes()).toBe(2);
    await turnTo(true);
    expect(askedTimes()).toBe(2);
  });

  it('reads once more when somebody joins while a read is out', async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    const answer = holdReads();
    const view = await open();
    await Onyx.merge(LINK_KEY, link(ANN, BOB));
    await settleTurns();
    // Answered before Bob was there
    onServer = {items: wire(ANN, START)};
    await answer();
    expect(order(view)).toEqual(['ann*', 'bob?']);
    onServer = {items: {...wire(ANN, START), ...wire(BOB, START)}};
    await answer();
    expect(order(view)).toEqual(['ann*', 'bob*']);
    // And that was that.
    expect(askedTimes()).toBe(2);
  });

  it('leaves it at that when the read that was out fails', async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    const answer = holdReads();
    await open();
    await Onyx.merge(LINK_KEY, link(ANN, BOB));
    await settleTurns();
    await answer('unknown');
    expect(askedTimes()).toBe(1);
  });

  it('asks again for somebody who is back with another session', async () => {
    await Onyx.set(LINK_KEY, link(ANN));
    await open();
    expect(askedTimes()).toBe(1);
    await Onyx.merge(LINK_KEY, {members: {[ANN]: {session_id: 'annsNext'}}});
    await settleTurns();
    expect(askedTimes()).toBe(2);
  });

  it('asks again when somebody in it becomes a friend', async () => {
    await Onyx.set(LINK_KEY, link(ANN, BOB));
    mockFriends = {[ANN]: true};
    onServer = {items: wire(ANN, START)};
    const view = await open();
    expect(order(view)).toEqual(['ann*', 'bob']);
    onServer = {items: {...wire(ANN, START), ...wire(BOB, START)}};
    // Somebody who isn't in the link is none of its business.
    mockFriends = {[ANN]: true, [CAT]: true};
    await view.again();
    expect(askedTimes()).toBe(1);
    mockFriends = {[ANN]: true, [BOB]: true, [CAT]: true};
    await view.again();
    expect(askedTimes()).toBe(2);
    expect(order(view)).toEqual(['ann*', 'bob*']);
  });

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
    await settleTurns();
    expect(askedTimes()).toBe(1);
  });

  it('asks again when somebody joins, and for nothing else in the link', async () => {
    // The link itself gets here after the screen has asked.
    const view = await open();
    expect(askedTimes()).toBe(1);
    await Onyx.set(LINK_KEY, link(ANN));
    await settleTurns();
    expect(askedTimes()).toBe(1);

    await Onyx.merge(LINK_KEY, {
      members: {
        [BOB]: {status: 'invited', invited_by: ANN, invited_at: NOW},
      },
    });
    await settleTurns();
    expect(askedTimes()).toBe(1);
    await Onyx.merge(LINK_KEY, {
      members: {[BOB]: {status: 'active', session_id: 'bobs', joined_at: NOW}},
    });
    await settleTurns();
    expect(askedTimes()).toBe(2);
    await end(ANN, NOW);
    await Onyx.merge(LINK_KEY, {members: {[BOB]: null}});
    await settleTurns();
    expect(order(view)).toEqual(['ann?']);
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
    await settleTurns();
    expect(view.result.current).toEqual({rows: []});
    expect(openJoinedEntries).not.toHaveBeenCalled();
  });
});
