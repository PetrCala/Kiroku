/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * What the feed, the page behind a joint entry and the answer to an invite read
 * from this device: who is in it, and what a session that was just deleted, a
 * left link or an old answer does to it.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useJoinedEntries from '@hooks/useJoinedEntries';
import useJoinedSession from '@hooks/useJoinedSession';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useSessionFeed from '@hooks/useSessionFeed';
import useSessionsForInvite from '@hooks/useSessionsForInvite';
import {getFeedEntryItems, getFeedItemId} from '@libs/SessionFeed';
import {openJoinedSession} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  FeedItem,
  JoinedInvite,
  JoinedSession,
} from '@src/types/onyx';

const ME = 'me';
const ANN = 'ann';
const BOB = 'bob';
const LINK = '-Link';
const HOUR = 3_600_000;
const START = 1_700_000_000_000;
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
  default: () => ({
    profile: {display_name: 'Me'},
    friends: mockFriends,
    blocked: mockBlocked,
  }),
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));

// Nothing here is about reading a page, and the real ones reach native modules
// Jest can't load.
jest.mock('@userActions/SessionFeed', () => ({
  __esModule: true,
  fetchSessionsPage: jest.fn(() => new Promise(() => {})),
  fetchFeedPage: jest.fn(() => new Promise(() => {})),
}));

let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
}));

let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));

jest.mock('@userActions/JoinedSession', () => ({
  openJoinedSession: jest.fn(),
}));

const settle = () =>
  act(
    () =>
      new Promise<void>(resolve => {
        setTimeout(resolve, 20);
      }),
  );

function session(
  start: number,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: start,
    end_time: start + HOUR,
    ...overrides,
  };
}

const linked = (start: number, overrides: Partial<DrinkingSession> = {}) =>
  session(start, {joined_id: LINK, ...overrides});

function wire(
  owner: string,
  sessionId: string,
  start: number,
  joinedID?: string,
): Record<string, FeedItem> {
  return {
    [getFeedItemId(owner, sessionId)]: {
      owner_uid: owner,
      session_id: sessionId,
      session: {start_time: start},
      ...(joinedID && {joined_id: joinedID}),
    },
  };
}

/** The user's own sessions, all of them unless told how far back they go. */
async function seedOwn(
  sessions: DrinkingSessionList,
  loadedFrom = 0,
): Promise<void> {
  await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: sessions});
  await Onyx.set(ONYXKEYS.SESSIONS_LOADED_FROM, {[ME]: loadedFrom});
}

const hold = (sessionId: string | null) =>
  Onyx.set(
    ONYXKEYS.HELD_SESSION_DELETE,
    sessionId === null ? null : {userID: ME, sessionId},
  );

beforeAll(() => Onyx.init({keys: ONYXKEYS}));
beforeEach(async () => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockIsFocused = true;
  mockIsOffline = false;
  mockFriends = {[ANN]: true, [BOB]: true};
  mockBlocked = undefined;
  await Onyx.clear();
  await settle();
});

describe('the feed', () => {
  const read = (view: {result: {current: ReturnType<typeof useSessionFeed>}}) =>
    view.result.current.entries.map(entry =>
      getFeedEntryItems(entry).map(({sessionId}) => sessionId),
    );
  const render = async () => {
    const view = renderHook(() => useSessionFeed(ME, true));
    await settle();
    return view;
  };

  beforeEach(async () => {
    await seedOwn({mine: linked(START), alone: session(START - 5 * HOUR)});
    await Onyx.set(ONYXKEYS.SESSION_FEED, {
      items: {
        ...wire(ANN, 'anns', START - HOUR, LINK),
        ...wire(BOB, 'bobs', START - 9 * HOUR),
      },
    });
  });

  it('shows the evening as one, and lists the sessions one by one too', async () => {
    const view = await render();
    expect(read(view)).toEqual([['mine', 'anns'], ['alone'], ['bobs']]);
    expect(view.result.current.items.map(({sessionId}) => sessionId)).toEqual([
      'mine',
      'anns',
      'alone',
      'bobs',
    ]);
  });

  it('leaves out a session while its delete can be undone, and only that', async () => {
    const view = await render();
    await hold('mine');
    await settle();
    expect(read(view)).toEqual([['anns'], ['alone'], ['bobs']]);
    await hold(null);
    await settle();
    expect(read(view)[0]).toEqual(['mine', 'anns']);
  });

  it('shows every session on its own with joined sessions off', async () => {
    mockIsEnabled = false;
    const view = await render();
    expect(read(view)).toEqual([['mine'], ['anns'], ['alone'], ['bobs']]);
    expect(view.result.current.entries).toEqual(view.result.current.items);
  });
});

describe('useJoinedEntries', () => {
  const render = async (joinedID: string | undefined = LINK) => {
    const view = renderHook(() => useJoinedEntries(joinedID));
    await settle();
    return view;
  };
  const parts = (view: Awaited<ReturnType<typeof render>>) =>
    view.result.current.parts.map(({sessionId}) => sessionId);
  const kim = {display_name: 'Kim', photo_url: ''};

  it('starts from what the feed has, until the page itself is read', async () => {
    await seedOwn({mine: linked(START), other: session(START + HOUR)});
    await Onyx.set(ONYXKEYS.SESSION_FEED, {
      items: {
        ...wire(ANN, 'anns', START + HOUR, LINK),
        ...wire(BOB, 'bobs', START, '-Other'),
      },
    });
    const view = await render();
    expect(parts(view)).toEqual(['mine', 'anns']);
    expect(view.result.current).toMatchObject({
      others: [],
      ownSessionId: 'mine',
      hasLoaded: false,
    });

    await Onyx.set(ENTRIES_KEY, {
      // The page's own answer needn't say which link it's about.
      items: {
        ...wire(ANN, 'anns', START + HOUR),
        ...wire(BOB, 'bobs', START - HOUR),
        ...wire(ME, 'mine', START),
      },
      others: {kim},
    });
    await settle();
    expect(parts(view)).toEqual(['mine', 'bobs', 'anns']);
    expect(view.result.current).toMatchObject({
      others: [{userID: 'kim', profile: kim}],
      ownSessionId: 'mine',
      hasLoaded: true,
    });
  });

  it('takes one pushed session for that, and not for all there are', async () => {
    await seedOwn({mine: linked(START)});
    await Onyx.set(ONYXKEYS.SESSION_FEED, {
      items: {
        ...wire(ANN, 'anns', START + HOUR, LINK),
        ...wire(BOB, 'bobs', START + 2 * HOUR, LINK),
      },
    });
    const view = await render();
    await Onyx.merge(ENTRIES_KEY, {
      as_of: START,
      items: wire(ANN, 'anns', START - HOUR, LINK),
    });
    await settle();
    expect(parts(view)).toEqual(['mine', 'anns', 'bobs']);
    expect(view.result.current.parts[1].session.start_time).toBe(START - HOUR);
    expect(view.result.current.hasLoaded).toBe(false);

    // Bob's isn't to be seen any more, which the feed doesn't know yet.
    await Onyx.merge(ENTRIES_KEY, {
      as_of: START,
      others: {[BOB]: {display_name: 'Bob', photo_url: ''}},
    });
    await settle();
    expect(parts(view)).toEqual(['mine', 'anns']);

    await Onyx.set(ENTRIES_KEY, {
      as_of: START,
      items: {
        ...wire(ME, 'mine', START, LINK),
        ...wire(ANN, 'anns', START - HOUR, LINK),
      },
    });
    await settle();
    expect(view.result.current.hasLoaded).toBe(true);
  });

  it("shows the user's own as it is here, not as it was read", async () => {
    await seedOwn({mine: linked(START, {name: 'New name', ongoing: true})});
    await Onyx.set(ENTRIES_KEY, {items: wire(ME, 'mine', START)});
    const [mine] = (await render()).result.current.parts;
    expect(mine).toMatchObject({
      isOwn: true,
      joinedID: LINK,
      session: {name: 'New name', ongoing: true},
    });
  });

  it('is without the own session once it was left or deleted', async () => {
    const items = {...wire(ME, 'mine', START), ...wire(ANN, 'anns', START)};
    await Onyx.set(ENTRIES_KEY, {items});
    await seedOwn({mine: linked(START)});
    const view = await render();
    expect(parts(view)).toEqual(['mine', 'anns']);

    // The delete can still be undone.
    await hold('mine');
    await settle();
    expect(parts(view)).toEqual(['anns']);
    expect(view.result.current.ownSessionId).toBeUndefined();
    await hold(null);
    await settle();
    expect(parts(view)).toEqual(['mine', 'anns']);

    await seedOwn({mine: session(START)});
    await settle();
    expect(parts(view)).toEqual(['anns']);

    await seedOwn({});
    await settle();
    expect(parts(view)).toEqual(['anns']);
  });

  it("takes the user's own from the page when it's older than what is loaded", async () => {
    await Onyx.set(ENTRIES_KEY, {
      items: {...wire(ME, 'mine', START), ...wire(ANN, 'anns', START)},
    });
    await seedOwn({recent: session(START + 90 * HOUR)}, START + 48 * HOUR);
    const view = await render();
    expect(parts(view)).toEqual(['mine', 'anns']);
    expect(view.result.current.parts[0].isOwn).toBe(true);
    expect(view.result.current.ownSessionId).toBe('mine');
  });

  it('is without somebody unfriended or blocked since it was read', async () => {
    await Onyx.set(ENTRIES_KEY, {
      items: {...wire(ANN, 'anns', START), ...wire(BOB, 'bobs', START)},
    });
    mockFriends = {[ANN]: true, [BOB]: true};
    mockBlocked = {[BOB]: true};
    expect(parts(await render())).toEqual(['anns']);
    mockFriends = {};
    expect(parts(await render())).toEqual([]);
  });

  it('has nothing with joined sessions off, or for no link', async () => {
    await seedOwn({mine: linked(START)});
    await Onyx.set(ENTRIES_KEY, {items: wire(ANN, 'anns', START)});
    expect(
      renderHook(() => useJoinedEntries(undefined)).result.current.parts,
    ).toEqual([]);
    mockIsEnabled = false;
    expect((await render()).result.current).toEqual({
      parts: [],
      others: [],
      ownSessionId: undefined,
      hasLoaded: false,
    });
  });
});

describe('useJoinedSession', () => {
  const link: JoinedSession = {
    id: LINK,
    members: {[ME]: {status: 'active', session_id: 'mine', joined_at: 1}},
    member_profiles: {},
  };
  const render = async (joinedID?: string) => {
    const view = renderHook(() => useJoinedSession(joinedID));
    await settle();
    return view.result.current;
  };

  it('gives the link, and nothing of one that is not here whole', async () => {
    await Onyx.set(LINK_KEY, link);
    expect(await render(LINK)).toEqual(link);
    expect(await render('-Other')).toBeUndefined();
    expect(await render(undefined)).toBeUndefined();

    // News of somebody in a link this device was never sent.
    await Onyx.set(LINK_KEY, null);
    await Onyx.merge(LINK_KEY, {
      id: LINK,
      members: {[ANN]: {status: 'active', session_id: 'anns', joined_at: 2}},
    });
    expect(await render(LINK)).toBeUndefined();
  });

  it('gives nothing with joined sessions off', async () => {
    await Onyx.set(LINK_KEY, link);
    mockIsEnabled = false;
    expect(await render(LINK)).toBeUndefined();
  });
});

describe('useOpenJoinedSession', () => {
  it('reads the link when the screen comes into focus, and back online', () => {
    const view = renderHook(
      ({joinedID}: {joinedID: string | undefined}) =>
        useOpenJoinedSession(joinedID),
      {initialProps: {joinedID: undefined as string | undefined}},
    );
    const update = (joinedID: string | undefined = LINK) =>
      view.rerender({joinedID});
    expect(openJoinedSession).not.toHaveBeenCalled();
    update();
    expect(jest.mocked(openJoinedSession).mock.calls).toEqual([[LINK]]);
    update();
    expect(openJoinedSession).toHaveBeenCalledTimes(1);

    mockIsFocused = false;
    update();
    mockIsFocused = true;
    update();
    expect(openJoinedSession).toHaveBeenCalledTimes(2);

    mockIsOffline = true;
    update();
    expect(openJoinedSession).toHaveBeenCalledTimes(2);
    mockIsOffline = false;
    update();
    expect(openJoinedSession).toHaveBeenCalledTimes(3);
  });

  it('passes on what came of each read', async () => {
    jest
      .mocked(openJoinedSession)
      .mockResolvedValueOnce({kind: 'unknown'})
      .mockResolvedValueOnce({kind: 'ok'});
    const onRead = jest.fn();
    const view = renderHook(() => useOpenJoinedSession(LINK, onRead));
    await act(async () => {});
    expect(onRead.mock.calls).toEqual([['unknown']]);
    mockIsFocused = false;
    view.rerender(undefined);
    mockIsFocused = true;
    view.rerender(undefined);
    await act(async () => {});
    expect(onRead.mock.calls).toEqual([['unknown'], ['ok']]);
  });

  it('reads nothing with joined sessions off', () => {
    mockIsEnabled = false;
    renderHook(() => useOpenJoinedSession(LINK));
    expect(openJoinedSession).not.toHaveBeenCalled();
  });
});

describe('useSessionsForInvite', () => {
  const NOW = START + 72 * HOUR;
  const invite: JoinedInvite = {
    joined_id: LINK,
    invited_by: ANN,
    invited_at: START,
    start_time: START,
    end_time: START + 4 * HOUR,
  };
  const render = async (given: JoinedInvite | undefined, now = NOW) => {
    const view = renderHook(() => useSessionsForInvite(given, now));
    await settle();
    return view.result.current.map(({sessionId}) => sessionId);
  };

  it('offers the sessions of that evening, the closest first', async () => {
    await seedOwn({
      dayAfter: session(START + 27 * HOUR),
      tooLate: session(START + 29 * HOUR),
      tooEarly: session(START - 26 * HOUR),
      lunch: session(START - 3 * HOUR),
      during: session(START + 2 * HOUR),
      sameStart: session(START),
    });
    expect(await render(invite)).toEqual([
      'sameStart',
      'during',
      'lunch',
      'dayAfter',
    ]);
  });

  it('leaves out what cannot be linked, and what was just deleted', async () => {
    await seedOwn({
      shared: session(START, {shared: true}),
      old: {start_time: START, end_time: START},
      deleted: session(START),
      fine: session(START),
    });
    await hold('deleted');
    expect(await render(invite)).toEqual(['fine']);
  });

  it("doesn't take an evening for a week when the invite says it was going on", async () => {
    await seedOwn({
      sameNight: session(START + HOUR),
      twoDaysOn: session(START + 60 * HOUR),
    });
    expect(
      await render({...invite, end_time: undefined, ongoing: true}),
    ).toEqual(['sameNight']);
  });

  it('counts a running one until now', async () => {
    await seedOwn({
      running: session(START - 30 * HOUR, {
        ongoing: true,
        end_time: START - 30 * HOUR,
      }),
    });
    expect(await render(invite, START + HOUR)).toEqual(['running']);
  });

  it('has none without an invite, or with joined sessions off', async () => {
    await seedOwn({fine: session(START)});
    expect(await render(undefined)).toEqual([]);
    mockIsEnabled = false;
    expect(await render(invite)).toEqual([]);
  });
});
