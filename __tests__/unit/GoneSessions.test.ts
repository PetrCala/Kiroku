/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * Which of somebody else's sessions the answer to their calendar's window read
 * takes off this device, and which it leaves (`GoneSessions`).
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS} from '@libs/API/types';
import * as SessionWindow from '@libs/SessionWindow';
import {
  getAnswersApplied,
  namesSession,
  withoutGoneSessions,
} from '@libs/GoneSessions';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserDrinkingSessionsList} from '@src/types/onyx';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

let mockSignedIn: string | undefined;
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: mockSignedIn ? {uid: mockSignedIn} : null,
  }),
}));

const ME = 'me';
const ANN = 'ann';
const BEN = 'ben';
const CAT = 'cat';
const DAN = 'dan';
const FROM = 1000;

type Sessions = Record<string, {start_time?: unknown} | null>;

async function hold(sessionsByUser: Record<string, Sessions>): Promise<void> {
  await Onyx.set(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
    sessionsByUser as unknown as UserDrinkingSessionsList,
  );
}

function sessionsMerge(userID: string, sessions: Sessions | null): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[userID]: sessions},
  } as OnyxUpdate;
}

/** The read of a person's window, as the calendar makes it now. */
function windowRead(userID = ANN, data: Record<string, unknown> = {}): Request {
  return {
    command: READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
    data: {
      userID,
      from: FROM,
      sessionAnswersAtRead: getAnswersApplied(),
      ...data,
    },
  };
}

function pageRead(userID = ANN, before?: number): Request {
  return {
    command: READ_COMMANDS.OPEN_SESSIONS_PAGE,
    data: {userID, before, limit: 20},
  };
}

function answer(
  userID: string,
  sessions: Sessions | null,
  nextCursor?: number | null,
): Response {
  return {
    jsonCode: 200,
    onyxData: [sessionsMerge(userID, sessions)],
    sessionsPage: nextCursor === undefined ? undefined : {nextCursor, count: 1},
  };
}

const nothingWaits = () => false;

/** The sessions of `userID` that applying the answer takes out. */
function gone(
  request: Request,
  response: Response,
  userID = ANN,
  isOnItsWay: (userID: string, sessionId: string) => boolean = nothingWaits,
): string[] {
  const onyxData = response.onyxData ?? [];
  const applied = withoutGoneSessions(request, response, onyxData, isOnItsWay);
  if (applied === onyxData) {
    return [];
  }
  // What's gone goes first, and the answer follows as it came.
  expect(applied.slice(1)).toEqual(onyxData);
  const removed = applied[0].value as Record<string, Sessions>;
  expect(Object.keys(removed)).toEqual([userID]);
  expect(Object.values(removed[userID]).every(value => value === null)).toBe(
    true,
  );
  return Object.keys(removed[userID]).sort();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockSignedIn = ME;
  await Onyx.clear();
});

describe("the answer to a friend's window", () => {
  it('takes out what the device holds in the window and the answer lacks', async () => {
    await hold({
      [ANN]: {
        kept: {start_time: 3000},
        deleted: {start_time: 2000},
        nowPrivate: {start_time: FROM},
      },
    });

    expect(gone(windowRead(), answer(ANN, {kept: {start_time: 3000}}))).toEqual(
      ['deleted', 'nowPrivate'],
    );
  });

  it('takes out all of the window when the answer has no session', async () => {
    await hold({[ANN]: {a: {start_time: 3000}, b: {start_time: 2000}}});

    expect(gone(windowRead(), answer(ANN, {}))).toEqual(['a', 'b']);
  });

  it('leaves the answer as it is when nothing is gone', async () => {
    await hold({[ANN]: {a: {start_time: 3000}}});
    const response = answer(ANN, {
      a: {start_time: 3000},
      fresh: {start_time: 4000},
    });

    expect(
      withoutGoneSessions(
        windowRead(),
        response,
        response.onyxData ?? [],
        nothingWaits,
      ),
    ).toBe(response.onyxData);
  });

  it('stops at the end of a window that has one', async () => {
    await hold({
      [ANN]: {inside: {start_time: 1999}, atEnd: {start_time: 2000}},
    });

    expect(gone(windowRead(ANN, {before: 2000}), answer(ANN, {}))).toEqual([
      'inside',
    ]);
  });

  it("leaves a session whose start the device doesn't know", async () => {
    await hold({
      [ANN]: {
        noStart: {},
        textStart: {start_time: '3000'},
        gone: {start_time: 3000},
      },
    });

    expect(gone(windowRead(), answer(ANN, {}))).toEqual(['gone']);
  });

  it("takes out only that person's copy of a session several people hold", async () => {
    await hold({
      [ANN]: {joined: {start_time: 3000}},
      [BEN]: {joined: {start_time: 3000}},
      [ME]: {joined: {start_time: 3000}},
    });

    // `gone` checks that the update names nobody but Ann.
    expect(gone(windowRead(), answer(ANN, {}))).toEqual(['joined']);
  });
});

describe('what the device holds from before the window', () => {
  // A window as deep as the enlarged calendar first asks for, and the one a
  // profile reads.
  const deep = () =>
    SessionWindow.getWindowFrom(CONST.SESSIONS_ENLARGED_FETCH_MONTHS);
  const short = () =>
    SessionWindow.getWindowFrom(CONST.SESSIONS_INITIAL_FETCH_MONTHS);

  it('goes with a window that deep, when no answer of this run brought it', async () => {
    const from = deep();
    await hold({
      [ANN]: {
        inWindow: {start_time: from},
        leftBehind: {start_time: from - 1},
        longAgo: {start_time: 1},
      },
    });

    expect(
      gone(
        windowRead(ANN, {from}),
        answer(ANN, {inWindow: {start_time: from}}),
      ),
    ).toEqual(['leftBehind', 'longAgo']);
  });

  it('goes with a deeper window as well', async () => {
    const from = deep() - 1000;
    await hold({[ANN]: {belowDeeper: {start_time: from - 1}}});

    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([
      'belowDeeper',
    ]);
  });

  it("stays under a profile's window", async () => {
    const from = short();
    await hold({
      [ANN]: {inWindow: {start_time: from}, belowShort: {start_time: from - 1}},
    });

    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([
      'inWindow',
    ]);
  });

  it('stays under a window one month short of that depth', async () => {
    const from = SessionWindow.getWindowFrom(
      CONST.SESSIONS_ENLARGED_FETCH_MONTHS - 1,
    );
    await hold({[ANN]: {belowAlmost: {start_time: from - 1}}});

    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([]);
  });

  it('stays once a page of this run has brought it', async () => {
    const from = deep();
    await hold({
      [ANN]: {paged: {start_time: from - 1}, notPaged: {start_time: from - 2}},
    });
    const page = answer(ANN, {paged: {start_time: from - 1}}, null);
    withoutGoneSessions(
      pageRead(ANN, from),
      page,
      page.onyxData ?? [],
      nothingWaits,
    );

    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([
      'notPaged',
    ]);
  });

  it('stays once a deeper window of this run has brought it', async () => {
    const from = deep();
    const deeper = answer(ANN, {fromDeeper: {start_time: from - 1}});
    withoutGoneSessions(
      windowRead(ANN, {from: from - 10}),
      deeper,
      deeper.onyxData ?? [],
      nothingWaits,
    );
    await hold({[ANN]: {fromDeeper: {start_time: from - 1}}});

    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([]);
  });

  it('stays when something that waits names it', async () => {
    const from = deep();
    await hold({
      [ANN]: {
        waitedBelow: {start_time: from - 1},
        goneBelow: {start_time: from - 2},
      },
    });

    expect(
      gone(
        windowRead(ANN, {from}),
        answer(ANN, {}),
        ANN,
        (userID, sessionId) => userID === ANN && sessionId === 'waitedBelow',
      ),
    ).toEqual(['goneBelow']);
  });

  it("stays when the device doesn't know its start", async () => {
    const from = deep();
    await hold({[ANN]: {noStartBelow: {}, textStartBelow: {start_time: '1'}}});

    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([]);
  });

  it("stays when it's the signed-in user's own, or another person's", async () => {
    const from = deep();
    await hold({
      [ANN]: {annsBelow: {start_time: from - 1}},
      [BEN]: {bensBelow: {start_time: from - 1}},
      [ME]: {myBelow: {start_time: from - 1}},
    });

    expect(gone(windowRead(ME, {from}), answer(ME, {}), ME)).toEqual([]);
    // `gone` checks that the update names nobody but Ann.
    expect(gone(windowRead(ANN, {from}), answer(ANN, {}))).toEqual([
      'annsBelow',
    ]);
  });

  it('stays while the floor says another tab has read further back than this run', async () => {
    const from = deep();
    // Cat's sessions haven't been read in this run yet.
    await hold({[CAT]: {belowForCat: {start_time: from - 1}}});
    await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[CAT]: from - 1});

    expect(gone(windowRead(CAT, {from}), answer(CAT, {}), CAT)).toEqual([]);
  });

  it('goes under a floor that this run has reached itself', async () => {
    const from = deep();
    await hold({[DAN]: {belowForDan: {start_time: from - 1}}});
    await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[DAN]: from});

    expect(gone(windowRead(DAN, {from}), answer(DAN, {}), DAN)).toEqual([
      'belowForDan',
    ]);
  });

  it('stays on every answer that takes nothing out of the window either', async () => {
    const from = deep();
    await hold({[ANN]: {keptBelow: {start_time: from - 1}}});
    const unstamped = windowRead(ANN, {from, sessionAnswersAtRead: undefined});
    const stampedPage = pageRead(ANN, from);
    stampedPage.data = {
      ...stampedPage.data,
      sessionAnswersAtRead: getAnswersApplied(),
    };

    expect(gone(unstamped, answer(ANN, {}))).toEqual([]);
    expect(gone(stampedPage, answer(ANN, {}, null))).toEqual([]);
    expect(gone(windowRead(ANN, {from}), answer(ANN, null))).toEqual([]);
    expect(
      gone(windowRead(ANN, {from}), {...answer(ANN, {}), jsonCode: 500}),
    ).toEqual([]);
    expect(gone(windowRead(ANN, {from}), {jsonCode: 200})).toEqual([]);
    expect(gone(windowRead(ANN, {from}), answer(BEN, {}))).toEqual([]);
  });
});

describe('what takes nothing out', () => {
  beforeEach(() =>
    hold({
      [ANN]: {a: {start_time: 3000}},
      [ME]: {mine: {start_time: 3000}, unsent: {start_time: 4000}},
    }),
  );

  it("the signed-in user's own window, even when it's read as a friend's", () => {
    expect(
      gone(windowRead(ME), answer(ME, {mine: {start_time: 3000}}), ME),
    ).toEqual([]);
  });

  it('an answer that lands while nobody is known to be signed in', () => {
    mockSignedIn = undefined;

    expect(gone(windowRead(), answer(ANN, {}))).toEqual([]);
  });

  it("a read that doesn't say when it was made", () => {
    const unstamped = windowRead(ANN, {sessionAnswersAtRead: undefined});

    expect(gone(unstamped, answer(ANN, {}))).toEqual([]);
  });

  it('a page of their history, even one that says when it was made', () => {
    const stamped = pageRead();
    stamped.data = {...stamped.data, sessionAnswersAtRead: getAnswersApplied()};

    expect(gone(pageRead(), answer(ANN, {}, null))).toEqual([]);
    expect(gone(stamped, answer(ANN, {}, null))).toEqual([]);
  });

  it('a refusal, which drops the whole map by itself', () => {
    expect(gone(windowRead(), answer(ANN, null))).toEqual([]);
  });

  it('an answer that failed', () => {
    expect(gone(windowRead(), {...answer(ANN, {}), jsonCode: 500})).toEqual([]);
  });

  it('an answer without their sessions', () => {
    expect(gone(windowRead(), {jsonCode: 200})).toEqual([]);
    expect(gone(windowRead(), {jsonCode: 200, onyxData: []})).toEqual([]);
    expect(gone(windowRead(), answer(BEN, {}))).toEqual([]);
  });

  it('an answer that does more to their sessions than list them', () => {
    const replaced = {
      jsonCode: 200,
      onyxData: [sessionsMerge(ANN, null), sessionsMerge(ANN, {})],
    };
    const set = {
      jsonCode: 200,
      onyxData: [
        sessionsMerge(ANN, {}),
        {
          onyxMethod: Onyx.METHOD.SET,
          key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
          value: {},
        } as OnyxUpdate,
      ],
    };

    expect(gone(windowRead(), replaced)).toEqual([]);
    expect(gone(windowRead(), set)).toEqual([]);
  });
});

describe('a session that is still on its way', () => {
  it('stays when something that waits names it', async () => {
    await hold({[ANN]: {waited: {start_time: 3000}, gone: {start_time: 2000}}});

    expect(
      gone(
        windowRead(),
        answer(ANN, {}),
        ANN,
        (userID, sessionId) => userID === ANN && sessionId === 'waited',
      ),
    ).toEqual(['gone']);
  });

  it('stays when another answer brought it while the read was in flight', async () => {
    await hold({[ANN]: {old: {start_time: 2000}}});
    // Read before the friend started a session, answered after a page had
    // brought it.
    const early = windowRead();
    const page = answer(ANN, {started: {start_time: 5000}}, null);
    withoutGoneSessions(pageRead(), page, page.onyxData ?? [], nothingWaits);
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ANN]: {started: {start_time: 5000}},
    });

    expect(gone(early, answer(ANN, {old: {start_time: 2000}}))).toEqual([]);
    // A read made after that page is newer than it.
    expect(gone(windowRead(), answer(ANN, {old: {start_time: 2000}}))).toEqual([
      'started',
    ]);
  });

  it('goes when the answer that brought it came before the read was made', async () => {
    const first = answer(ANN, {a: {start_time: 3000}});
    withoutGoneSessions(
      windowRead(),
      first,
      first.onyxData ?? [],
      nothingWaits,
    );
    await hold({[ANN]: {a: {start_time: 3000}}});

    expect(gone(windowRead(), answer(ANN, {}))).toEqual(['a']);
  });
});

describe('namesSession', () => {
  it('is true for a change to the session and for its removal', () => {
    expect(
      namesSession(sessionsMerge(ANN, {a: {start_time: 1}}), ANN, 'a'),
    ).toBe(true);
    expect(namesSession(sessionsMerge(ANN, {a: null}), ANN, 'a')).toBe(true);
  });

  it("is true when the person's sessions or everybody's are written at once", () => {
    expect(namesSession(sessionsMerge(ANN, null), ANN, 'a')).toBe(true);
    expect(
      namesSession(
        {
          onyxMethod: Onyx.METHOD.SET,
          key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
          value: {},
        },
        ANN,
        'a',
      ),
    ).toBe(true);
  });

  it('is false for another session, another person and another key', () => {
    expect(
      namesSession(sessionsMerge(ANN, {b: {start_time: 1}}), ANN, 'a'),
    ).toBe(false);
    expect(
      namesSession(sessionsMerge(BEN, {a: {start_time: 1}}), ANN, 'a'),
    ).toBe(false);
    expect(
      namesSession(
        {
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.SESSIONS_LOADED_FROM,
          value: {[ANN]: 1},
        },
        ANN,
        'a',
      ),
    ).toBe(false);
  });
});

describe('when the read was made', () => {
  it('stays on the device: the request to the server has none of it', () => {
    const route = getKirokuRoute(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS);
    const data = {userID: ANN, from: FROM, sessionAnswersAtRead: 3};

    expect(route?.method).toBe('get');
    expect(route?.toPath?.(data)).toBe(`/v1/users/${ANN}/sessions`);
    expect(route?.toQuery?.(data)).toEqual({from: FROM});
  });
});
