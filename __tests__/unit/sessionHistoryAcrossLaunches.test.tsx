/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */
/* eslint-disable rulesdir/no-api-in-views -- the test sends a session write through the real API layer, it is not a view */

/**
 * The signed-in user's session history across cold starts, on the real
 * request pipeline (action -> API -> middleware -> OnyxUpdates -> Onyx) with
 * only the HTTP layer stubbed by a small server that holds sessions and an
 * update counter per user.
 *
 * The history stays on the device from one launch to the next and is read
 * again only when it may have changed. Each case below is a way that could go
 * wrong: a session left on the device that the server no longer has (a
 * ghost), or one the server has that the device lost (a hole).
 *
 * The server here numbers its updates the way kiroku-api does: one per write,
 * kept in a log it can replay, pushed to the other devices, and stamped on
 * the answer to the device that made the write. Like kiroku-api's, the log is
 * best effort: it can lack an update the counter has counted, and a replay
 * does not say so.
 */
import {act, render} from '@testing-library/react-native';
import {subMonths} from 'date-fns';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import OwnSessionHistorySync from '@components/OwnSessionHistorySync';
import * as API from '@libs/API';
import HttpsError from '@libs/Errors/HttpsError';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import Pusher from '@libs/Pusher/EventType';
import PusherUtils from '@libs/PusherUtils';
import * as SessionWindow from '@libs/SessionWindow';
import * as App from '@userActions/App';
import * as Calendar from '@userActions/Calendar';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

// Who is signed in. A test changes it to sign someone else in.
let mockUserID = 'user-1';
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: mockUserID}}}),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: mockUserID}}),
}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

jest.setTimeout(30000);

const ME = 'user-1';
const SOMEONE_ELSE = 'user-2';

type Data = Record<string, unknown>;
type Sessions = Record<string, Data>;

const RECENT = {start_time: subMonths(new Date(), 1).getTime(), note: 'recent'};
const OLD = {start_time: subMonths(new Date(), 10).getTime(), note: 'old'};
const OLDER = {start_time: subMonths(new Date(), 20).getTime(), note: 'older'};

type Update = {
  lastUpdateID: number;
  previousUpdateID: number;
  onyxData: OnyxUpdate[];
};

/**
 * The server: each user's sessions, their update counter, which every write
 * to their data moves (`lastUpdateID` on `GET /v1/app/open`), and the log of
 * those updates.
 */
let server: {
  sessions: Record<string, Sessions>;
  updateID: Record<string, number>;
  log: Record<string, Update[]>;
};

function mergeSessions(userID: string, value: unknown): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[userID]: value},
  } as OnyxUpdate;
}

// How many updates back the server replays its log.
const LOG_REPLAY_LIMIT = 500;

/**
 * One write on the server: the sessions change, the counter moves by one, and
 * the update goes in the log. Its data is what a session write publishes: each
 * session it touched cleared, then put back unless it is gone.
 *
 * `isLogged: false` is a write whose log entry the server failed to store. By
 * then kiroku-api has moved the counter, and it pushes nothing.
 */
function publish(
  change: (sessions: Sessions) => void,
  userID = mockUserID,
  isLogged = true,
): Update {
  const sessions = server.sessions[userID] ?? {};
  server.sessions[userID] = sessions;
  const before = JSON.parse(JSON.stringify(sessions)) as Sessions;
  change(sessions);
  const touched = [
    ...new Set([...Object.keys(before), ...Object.keys(sessions)]),
  ].filter(
    sessionID =>
      JSON.stringify(before[sessionID]) !== JSON.stringify(sessions[sessionID]),
  );
  const onyxData = touched.flatMap(sessionID => [
    mergeSessions(userID, {[sessionID]: null}),
    ...(sessions[sessionID]
      ? [mergeSessions(userID, {[sessionID]: {...sessions[sessionID]}})]
      : []),
  ]);
  const previousUpdateID = server.updateID[userID] ?? 0;
  const update = {
    lastUpdateID: previousUpdateID + 1,
    previousUpdateID,
    onyxData,
  };
  server.updateID[userID] = update.lastUpdateID;
  if (isLogged) {
    server.log[userID] = [...(server.log[userID] ?? []), update];
  }
  return update;
}

/** A write made from another device that this one hears nothing of. */
function writeElsewhere(change: (sessions: Sessions) => void): void {
  publish(change);
}

/** The same, with the update missing from the server's log. */
function writeElsewhereUnlogged(change: (sessions: Sessions) => void): void {
  publish(change, mockUserID, false);
}

/** The logged updates after `from` up to `to`, as one run of data. */
function replay(userID: string, from: number, to: number): OnyxUpdate[] {
  return (server.log[userID] ?? [])
    .filter(update => update.lastUpdateID > from && update.lastUpdateID <= to)
    .flatMap(update => update.onyxData);
}

function ok(onyxData: OnyxUpdate[] = [], lastUpdateID?: number) {
  return {jsonCode: 200, onyxData, lastUpdateID};
}

function sessionsWhere(
  userID: string,
  isIn: (session: Data) => boolean,
): Sessions {
  return Object.fromEntries(
    Object.entries(server.sessions[userID] ?? {}).filter(([, session]) =>
      isIn(session),
    ),
  );
}

/** What kiroku-api answers, for the routes these tests reach. */
function answer(command: string, data: Data): unknown {
  if (command === WRITE_COMMANDS.UPDATE_SESSION) {
    // A session write from this device: `session` is its new copy, or `null`
    // for a delete. The answer carries the update it published.
    const sessionID = String(data.sessionID);
    const session = data.session as Data | null;
    const update = publish(sessions => {
      if (session) {
        // eslint-disable-next-line no-param-reassign -- the server's own copy
        sessions[sessionID] = session;
      } else {
        // eslint-disable-next-line no-param-reassign -- the server's own copy
        delete sessions[sessionID];
      }
    });
    return {jsonCode: 200, ...update};
  }
  if (command === SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES) {
    const from = Number(data.updateIDFrom);
    const to = Number(data.updateIDTo);
    if (to - from > LOG_REPLAY_LIMIT) {
      // More than the server replays: nothing, and no update id.
      return ok();
    }
    // Whatever the log holds of that stretch, stamped with its last update.
    return ok(replay(mockUserID, from, to), to);
  }
  if (
    command === WRITE_COMMANDS.OPEN_APP ||
    command === WRITE_COMMANDS.RECONNECT_APP
  ) {
    const current = server.updateID[mockUserID] ?? 0;
    if (typeof data.updateIDFrom === 'number') {
      // A reconnect that says how far the device got: the log from there, as
      // long as the server replays that far back. Nothing if none.
      const gap = current - data.updateIDFrom;
      if (gap === 0) {
        return ok();
      }
      if (gap > 0 && gap <= LOG_REPLAY_LIMIT) {
        return ok(replay(mockUserID, data.updateIDFrom, current), current);
      }
    }
    // The full payload: the caller's map cleared, then the window from
    // `sessionsFrom` (all of it without one) plus whatever is still live.
    const from = typeof data.sessionsFrom === 'number' ? data.sessionsFrom : 0;
    const window = sessionsWhere(
      mockUserID,
      session => Number(session.start_time) >= from || session.ongoing === true,
    );
    return ok(
      [mergeSessions(mockUserID, null), mergeSessions(mockUserID, window)],
      current,
    );
  }
  if (command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
    const userID = String(data.userID);
    const from = Number(data.from);
    const before =
      typeof data.before === 'number' ? data.before : Number.POSITIVE_INFINITY;
    return ok([
      mergeSessions(
        userID,
        sessionsWhere(
          userID,
          session =>
            Number(session.start_time) >= from &&
            Number(session.start_time) < before,
        ),
      ),
    ]);
  }
  return ok();
}

function requests(command: string): Data[] {
  return mockXhr.mock.calls
    .filter(([sent]) => sent === command)
    .map(([, data]) => data as Data);
}

const historyReads = () =>
  requests(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS);
const appOpens = () => requests(WRITE_COMMANDS.OPEN_APP);

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

function readOnce<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

async function deviceSessions(userID = mockUserID): Promise<Sessions> {
  const cached = await readOnce<Record<string, Sessions>>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return cached?.[userID] ?? {};
}

async function deviceFloor(userID = mockUserID): Promise<number | undefined> {
  const floors = await readOnce<Record<string, number>>(
    ONYXKEYS.SESSIONS_LOADED_FROM,
  );
  return floors?.[userID];
}

type Launch = {unmount: () => void};

/**
 * A cold start: what `setup` resets before anything mounts, then the
 * authenticated app, which opens the app and reads behind it. The request log
 * starts over, so each launch is judged by what it alone sent.
 */
async function launch(): Promise<Launch> {
  mockXhr.mockClear();
  Calendar.resetCalendarStateForColdLaunch();
  App.resetBootstrapStateForColdLaunch();
  await settle();
  const screen = render(
    <OnyxProvider>
      <OwnSessionHistorySync />
    </OnyxProvider>,
  );
  await act(async () => {
    App.openApp();
  });
  await settle();
  return screen;
}

/** Launch, let everything land, and close the app again. */
async function launchAndClose(): Promise<void> {
  const screen = await launch();
  screen.unmount();
}

/**
 * A write made from another device while this one runs: the update reaches it
 * as a push, the way `User.subscribeToUserEvents` hands one on.
 */
async function pushFromElsewhere(
  change: (sessions: Sessions) => void,
): Promise<void> {
  const update = publish(change);
  await act(async () => {
    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.PUSHER,
      lastUpdateID: update.lastUpdateID,
      previousUpdateID: update.previousUpdateID,
      updates: [
        {
          eventType: Pusher.MULTIPLE_EVENT_TYPE.ONYX_API_UPDATE,
          data: update.onyxData,
        },
      ],
    });
  });
  await settle();
}

/**
 * A session write from this device: `null` deletes the session. Like the real
 * ones it has something to do once it is answered, which the app does even
 * for an answer whose data it skips.
 */
function sendWrite(sessionID: string, session: Data | null): void {
  API.write(WRITE_COMMANDS.UPDATE_SESSION, {sessionID, session} as never, {
    optimisticData: [mergeSessions(mockUserID, {[sessionID]: session})],
    finallyData: [
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.IS_CREATING_NEW_SESSION,
        value: false,
      },
    ],
  });
}

async function writeHere(
  sessionID: string,
  session: Data | null,
): Promise<void> {
  await act(async () => {
    sendWrite(sessionID, session);
  });
  await settle();
}

/**
 * An edit of `old` from this device that the server refuses the way
 * kiroku-api does: with a 4xx, which the HTTP layer turns into an error. The
 * request queue then drops the write and rolls it back.
 */
function sendRefusedWrite(): void {
  mockXhr.mockImplementation((command: string, data: Data) =>
    command === WRITE_COMMANDS.UPDATE_SESSION
      ? Promise.reject(new HttpsError({message: 'Bad Request', status: '400'}))
      : Promise.resolve(answer(command, data)),
  );
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {sessionID: 'old', session: {note: 'refused'}} as never,
    {
      optimisticData: [mergeSessions(ME, {old: {note: 'refused'}})],
      failureData: [mergeSessions(ME, {old: {note: OLD.note}})],
    },
  );
}

const storedUpdateRanges = async () =>
  (await readOnce<Record<string, number>>(
    ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
  )) ?? {};

/**
 * Puts the device clock at `now`, `new Date()` included. Timers stay real, so
 * the app's promises and timeouts run as ever. `beforeEach` puts it back.
 */
function setClock(now: Date): void {
  jest.useFakeTimers({
    now,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  // What `User.subscribeToUserEvents` registers for a pushed update.
  PusherUtils.subscribeToMultiEvent(
    Pusher.MULTIPLE_EVENT_TYPE.ONYX_API_UPDATE,
    (updates: OnyxUpdate[]) => Onyx.update(updates),
  );
});

beforeEach(async () => {
  jest.useRealTimers();
  mockUserID = ME;
  server = {
    sessions: {[ME]: {older: {...OLDER}, old: {...OLD}, recent: {...RECENT}}},
    updateID: {[ME]: 12},
    log: {},
  };
  mockXhr.mockReset();
  mockXhr.mockImplementation((command: string, data: Data) =>
    Promise.resolve(answer(command, data)),
  );
  PersistedRequests.clear();
  await Onyx.clear();
  await settle();
});

describe('the session history across launches', () => {
  it('is read behind app open on the first launch', async () => {
    await launchAndClose();

    expect(appOpens()).toEqual([
      expect.objectContaining({
        sessionsFrom: SessionWindow.getBootSessionsFrom(),
      }),
    ]);
    expect(historyReads()).toEqual([
      expect.objectContaining({
        from: 0,
        before: SessionWindow.getBootSessionsFrom(),
      }),
    ]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceFloor()).toBe(0);
  });

  it('is not read again on the next launch when nothing changed', async () => {
    await launchAndClose();

    await launchAndClose();

    // App open still asks for its window, and only for its window.
    expect(appOpens()).toEqual([
      expect.objectContaining({
        sessionsFrom: SessionWindow.getBootSessionsFrom(),
      }),
    ]);
    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceFloor()).toBe(0);
  });

  it('stays unread launch after launch', async () => {
    await launchAndClose();
    await launchAndClose();

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('is not asked for again by a user who has nothing older', async () => {
    server.sessions[ME] = {recent: {...RECENT}};
    await launchAndClose();
    expect(historyReads()).toHaveLength(1);

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual({recent: RECENT});
  });

  it('is not asked for again by a user with no sessions and no updates at all', async () => {
    server = {sessions: {[ME]: {}}, updateID: {}, log: {}};
    await launchAndClose();
    expect(historyReads()).toHaveLength(1);

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceFloor()).toBe(0);
  });

  it('still takes a change to a recent session from app open', async () => {
    await launchAndClose();
    // Out of band: the server's copy changed without the counter moving.
    server.sessions[ME].recent = {start_time: RECENT.start_time};

    await launchAndClose();

    // The window is replaced on every launch (the note is gone, which a merge
    // could not do), and the older sessions were not asked for.
    expect(historyReads()).toEqual([]);
    expect((await deviceSessions()).recent).toEqual({
      start_time: RECENT.start_time,
    });
    expect((await deviceSessions()).old).toEqual(OLD);
  });
});

describe('a change made while the app was closed', () => {
  it('drops an old session deleted on another device', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
    expect(await deviceFloor()).toBe(0);
  });

  it('brings in an old session edited on another device', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // The note is gone and a drink was added: a replace, not a merge.
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.old = {start_time: OLD.start_time, drinks: {beer: 2}};
    });

    await launchAndClose();

    expect((await deviceSessions()).old).toEqual({
      start_time: OLD.start_time,
      drinks: {beer: 2},
    });
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('brings in an old session added on another device', async () => {
    await launchAndClose();
    const added = {
      start_time: subMonths(new Date(), 15).getTime(),
      note: 'added',
    };
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.added = added;
    });

    await launchAndClose();

    expect((await deviceSessions()).added).toEqual(added);
  });

  it('reads the history again after any update, and then stops again', async () => {
    await launchAndClose();
    // Something unrelated to sessions (a friend request, say) moves the
    // counter too. The device cannot tell, so it reads.
    writeElsewhere(() => undefined);
    await launchAndClose();
    expect(historyReads()).toHaveLength(1);

    await launchAndClose();

    expect(historyReads()).toEqual([]);
  });

  it('reads the history again however many updates it missed, far more than the server replays included', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.older;
    });
    // A cold start never asks for the log, so how far back the server replays
    // it makes no difference here. For an app that is running, see "a replay
    // of the server's log" and "a reconnect the server answers in full".
    server.updateID[ME] += 5000;

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({old: OLD, recent: RECENT});
  });
});

describe('updates the device stored while it ran', () => {
  it('keep the history through this device’s own writes', async () => {
    await launchAndClose();
    const screen = await launch();
    await writeHere('old', {start_time: OLD.start_time, drinks: {beer: 1}});
    await writeHere('older', null);
    screen.unmount();
    expect(server.updateID[ME]).toBe(14);

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceSessions()).toEqual({
      old: {start_time: OLD.start_time, drinks: {beer: 1}},
      recent: RECENT,
    });
    // The snapshot took stock of the two updates and has no more use for them.
    expect(await storedUpdateRanges()).toEqual({});

    // And the launch after that still has nothing to read.
    await launchAndClose();
    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('keep it through writes answered one right after the other', async () => {
    await launchAndClose();
    const screen = await launch();
    await act(async () => {
      sendWrite('old', {start_time: OLD.start_time, drinks: {beer: 1}});
      sendWrite('old', {start_time: OLD.start_time, drinks: {beer: 2}});
      sendWrite('recent', {start_time: RECENT.start_time, drinks: {wine: 1}});
    });
    await settle();
    screen.unmount();
    expect(server.updateID[ME]).toBe(15);

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('keep it through a push from another device, with the change in it', async () => {
    await launchAndClose();
    const screen = await launch();
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.older;
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.old = {start_time: OLD.start_time, drinks: {beer: 2}};
    });
    screen.unmount();

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual({
      old: {start_time: OLD.start_time, drinks: {beer: 2}},
      recent: RECENT,
    });
  });

  it('keep it through a write made while app open was still on its way', async () => {
    // The write waits behind app open in the queue, and both answers are
    // stored in one go: the snapshot's stock-taking first, the write after.
    let answerOpen: () => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command !== WRITE_COMMANDS.OPEN_APP) {
        return Promise.resolve(answer(command, data));
      }
      const snapshot = answer(command, data);
      return new Promise(resolve => {
        answerOpen = () => resolve(snapshot);
      });
    });
    const screen = await launch();
    await act(async () => {
      sendWrite('recent', {start_time: RECENT.start_time, drinks: {beer: 1}});
    });
    await settle();
    await act(async () => {
      answerOpen();
    });
    await settle();
    screen.unmount();
    expect(await storedUpdateRanges()).toEqual({13: 12});
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(answer(command, data)),
    );

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});

describe('a replay of the server’s log', () => {
  const deleteOlder = (sessions: Sessions) => {
    // eslint-disable-next-line no-param-reassign -- the server's own copy
    delete sessions.older;
  };
  const editOld = (sessions: Sessions) => {
    // eslint-disable-next-line no-param-reassign -- the server's own copy
    sessions.old = {start_time: OLD.start_time, drinks: {beer: 2}};
  };

  /** The app notices it is behind and asks for what it missed. */
  async function catchUp(): Promise<void> {
    await act(async () => {
      await App.getMissingOnyxUpdates(12, server.updateID[ME]);
    });
    await settle();
  }

  async function reconnect(): Promise<void> {
    await act(async () => {
      App.reconnectApp(12);
    });
    await settle();
  }

  it.each([
    ['the missed updates the app asks for', catchUp],
    ['a reconnect the server answers from the log', reconnect],
  ])(
    'brings the changes in with %s, and leaves the history to be read again',
    async (_name, replayLog) => {
      await launchAndClose();
      const screen = await launch();
      // Two updates the device got no push for.
      writeElsewhere(deleteOlder);
      writeElsewhere(editOld);

      await replayLog();
      screen.unmount();

      // The data is applied. Nothing is on record for the two updates: the
      // answer does not show that the log held them both.
      expect(await deviceSessions()).toEqual(server.sessions[ME]);
      expect(await storedUpdateRanges()).toEqual({});

      await launchAndClose();
      expect(historyReads()).toHaveLength(1);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);

      // Read from the server itself now, so from here on it is kept again.
      await launchAndClose();
      expect(historyReads()).toEqual([]);
    },
  );

  it.each([
    ['the missed updates the app asks for', catchUp],
    ['a reconnect the server answers from the log', reconnect],
  ])(
    'leaves no ghost when the log lacks an update, with %s',
    async (_name, replayLog) => {
      await launchAndClose();
      const screen = await launch();
      // `older` is deleted on another device and the server fails to log it:
      // the counter moves to 13 and nothing is pushed. Update 14 is logged.
      writeElsewhereUnlogged(deleteOlder);
      writeElsewhere(editOld);

      // The answer holds 14 alone, stamped as everything up to 14.
      await replayLog();
      screen.unmount();
      expect(await deviceSessions()).toEqual({
        ...server.sessions[ME],
        older: OLDER,
      });

      await launchAndClose();

      expect(historyReads()).toHaveLength(1);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);
      expect(await deviceSessions()).not.toHaveProperty('older');
    },
  );

  it('leaves no ghost when the app asked for more than the server replays', async () => {
    await launchAndClose();
    const screen = await launch();
    writeElsewhere(deleteOlder);
    server.updateID[ME] += LOG_REPLAY_LIMIT;

    // Nothing comes back, and nothing says how far the device now is.
    await catchUp();
    screen.unmount();
    expect(await deviceSessions()).toHaveProperty('older');
    expect(await storedUpdateRanges()).toEqual({});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('does not undo what a push has on record', async () => {
    await launchAndClose();
    const screen = await launch();
    await pushFromElsewhere(deleteOlder);
    // The app asks for a stretch it already holds. The answer is old news,
    // and its data is skipped.
    await act(async () => {
      await App.getMissingOnyxUpdates(12, 13);
    });
    await settle();
    screen.unmount();
    expect(await storedUpdateRanges()).toEqual({13: 12});

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});

describe('an update whose data never reached storage', () => {
  it('is not counted as stored before its data is', async () => {
    // The answer to a write waits in memory until the queue has drained. The
    // app takes note of the update right away, though, and that is all an app
    // killed at this point would have.
    await launchAndClose();
    const screen = await launch();
    let answerSecond: () => void = () => undefined;
    let writes = 0;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command !== WRITE_COMMANDS.UPDATE_SESSION) {
        return Promise.resolve(answer(command, data));
      }
      writes += 1;
      if (writes === 1) {
        return Promise.resolve(answer(command, data));
      }
      return new Promise(resolve => {
        answerSecond = () => resolve(answer(command, data));
      });
    });
    await act(async () => {
      sendWrite('old', {start_time: OLD.start_time, drinks: {beer: 1}});
      sendWrite('older', null);
    });
    await settle();

    expect(
      await readOnce(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT),
    ).toBe(13);
    expect(await storedUpdateRanges()).toEqual({});

    await act(async () => {
      answerSecond();
    });
    await settle();
    screen.unmount();
    expect(await storedUpdateRanges()).toEqual({13: 12, 14: 13});
  });

  it('has the history read again when the app was killed in between', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });
    // What the kill leaves behind: the note that update 13 was applied, and
    // neither its data nor the record that the data was stored.
    await Onyx.merge(
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      13,
    );
    await settle();

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
  });

  it('has the history read again when one update of several is missing', async () => {
    await launchAndClose();
    const screen = await launch();
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.added = {start_time: OLD.start_time + 1, note: 'added'};
    });
    // The next one never reaches the device.
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });
    screen.unmount();

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});

describe('a launch that cannot vouch for the history on the device', () => {
  it('reads it on the first launch after an update from a build that did not keep it', async () => {
    // What that build leaves behind: the whole history, a floor of 0 and the
    // applied update, with nothing changed on the server since. No baseline.
    // One of the sessions is a ghost that build would have dropped on launch.
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
        [ME]: {...server.sessions[ME], ghost: {start_time: OLD.start_time + 1}},
      },
      [ONYXKEYS.SESSIONS_LOADED_FROM]: {[ME]: 0},
      [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: 12,
    });
    await settle();

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);

    // From the second launch on it is kept.
    await launchAndClose();
    expect(historyReads()).toEqual([]);
  });

  it('reads it after a reinstall', async () => {
    await launchAndClose();
    await Onyx.clear();
    await settle();

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it once it is older than SESSIONS_HISTORY_MAX_AGE_DAYS', async () => {
    await launchAndClose();
    const day = 24 * 60 * 60 * 1000;
    // A ghost nothing reported: the device holds a session the server lost
    // without the counter moving.
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {ghost: {start_time: OLD.start_time + 1}},
    });
    await launchAndClose();
    expect(await deviceSessions()).toHaveProperty('ghost');

    const realNow = Date.now();
    const dateNow = jest
      .spyOn(Date, 'now')
      .mockImplementation(
        () => realNow + CONST.SESSIONS_HISTORY_MAX_AGE_DAYS * day,
      );
    try {
      await launchAndClose();
    } finally {
      dateNow.mockRestore();
    }

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  describe('once the month has turned and the window with it', () => {
    // The 28th and the 2nd after it: the window has moved by a month, and the
    // history is nowhere near SESSIONS_HISTORY_MAX_AGE_DAYS old.
    const today = new Date();
    const BEFORE = new Date(today.getFullYear(), today.getMonth(), 28, 12);
    const AFTER = new Date(today.getFullYear(), today.getMonth() + 1, 2, 12);

    it('reads it again on the first launch, and keeps it from then on', async () => {
      setClock(BEFORE);
      await launchAndClose();
      await launchAndClose();
      expect(historyReads()).toEqual([]);

      setClock(AFTER);
      await launchAndClose();

      expect(historyReads()).toEqual([
        expect.objectContaining({
          from: 0,
          before: SessionWindow.getBootSessionsFrom(),
        }),
      ]);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);

      await launchAndClose();
      expect(historyReads()).toEqual([]);
    });

    it('does not keep a session below the window the way an app-open answer held it', async () => {
      setClock(BEFORE);
      // In the oldest month of the window: below it once the month turns.
      const edge = {
        start_time: SessionWindow.getBootSessionsFrom() + 24 * 60 * 60 * 1000,
        note: 'as it was',
      };
      server.sessions[ME].edge = {...edge};
      await launchAndClose();

      // Another device edits it while this one opens the app. The server has
      // read the sessions when the write lands, and stamps the answer with
      // the counter the write has moved.
      mockXhr.mockImplementation((command: string, data: Data) => {
        if (command !== WRITE_COMMANDS.OPEN_APP) {
          return Promise.resolve(answer(command, data));
        }
        const asRead = answer(command, data) as Data;
        writeElsewhere(sessions => {
          // eslint-disable-next-line no-param-reassign -- the server's own copy
          sessions.edge = {...edge, note: 'edited elsewhere'};
        });
        return Promise.resolve({...asRead, lastUpdateID: server.updateID[ME]});
      });
      await launchAndClose();
      mockXhr.mockImplementation((command: string, data: Data) =>
        Promise.resolve(answer(command, data)),
      );
      // The device holds the session as it was, and counts the edit as seen.
      expect((await deviceSessions()).edge).toEqual(edge);

      setClock(AFTER);
      await launchAndClose();

      expect(historyReads()).toHaveLength(1);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);
    });
  });

  it('reads it again when a read put back what a write with no update id had removed', async () => {
    // The read is out when this device deletes `old`. The server removes it
    // and fails to publish the update, so the write's answer carries the data
    // and no update id. The read's answer, taken before, puts `old` back.
    let answerRead: () => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command === WRITE_COMMANDS.UPDATE_SESSION) {
        delete server.sessions[ME].old;
        return Promise.resolve(ok([mergeSessions(ME, {old: null})]));
      }
      if (command !== READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
        return Promise.resolve(answer(command, data));
      }
      const staleAnswer = answer(command, data);
      return new Promise(resolve => {
        answerRead = () => resolve(staleAnswer);
      });
    });
    const screen = await launch();
    await writeHere('old', null);
    await act(async () => {
      answerRead();
    });
    await settle();
    screen.unmount();
    // The ghost is on the device, and the counter never moved.
    expect(await deviceSessions()).toHaveProperty('old');
    expect(server.updateID[ME]).toBe(12);
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(answer(command, data)),
    );

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
  });

  it('reads it again when an update was applied while its last read was in flight', async () => {
    // The read is out when another device deletes `old`. The update lands
    // first, and the read's answer, taken before the delete, puts it back.
    let answerRead: () => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command !== READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
        return Promise.resolve(answer(command, data));
      }
      const staleAnswer = answer(command, data);
      return new Promise(resolve => {
        answerRead = () => resolve(staleAnswer);
      });
    });
    const screen = await launch();
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });
    expect(await deviceSessions()).not.toHaveProperty('old');
    await act(async () => {
      answerRead();
    });
    await settle();
    screen.unmount();
    // The ghost is on the device, and every update is accounted for.
    expect(await deviceSessions()).toHaveProperty('old');
    expect(await storedUpdateRanges()).toEqual({13: 12});
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(answer(command, data)),
    );

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
  });

  it('reads it when the previous launch never finished reading it', async () => {
    mockXhr.mockImplementation((command: string, data: Data) =>
      command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
        ? Promise.reject(new Error('500'))
        : Promise.resolve(answer(command, data)),
    );
    await launchAndClose();
    expect(await deviceSessions()).toEqual({recent: RECENT});
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(answer(command, data)),
    );

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceFloor()).toBe(0);
  });

  it('waits for app open before reading below a floor the last launch left', async () => {
    // The last launch reached back two months further than this one's window
    // and no further. The counter has moved, so app open replaces the map and
    // the floor goes up to its window: the read has to start from there, not
    // from the floor it found on the device.
    const lastFloor = subMonths(
      new Date(SessionWindow.getBootSessionsFrom()),
      2,
    ).getTime();
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {recent: RECENT}},
      [ONYXKEYS.SESSIONS_LOADED_FROM]: {[ME]: lastFloor},
      // It vouches for that floor, so the floor outlives the cold start.
      [ONYXKEYS.SESSIONS_HISTORY_BASELINE]: {
        rebuild: 'last-launch',
        userID: ME,
        at: Date.now(),
        updateID: 11,
        floor: lastFloor,
      },
      [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: 11,
    });
    await settle();
    let answerOpen: () => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command !== WRITE_COMMANDS.OPEN_APP) {
        return Promise.resolve(answer(command, data));
      }
      return new Promise(resolve => {
        answerOpen = () => resolve(answer(command, data));
      });
    });

    const screen = await launch();
    expect(await deviceFloor()).toBe(lastFloor);
    expect(historyReads()).toEqual([]);
    await act(async () => {
      answerOpen();
    });
    await settle();
    screen.unmount();

    expect(historyReads()).toEqual([
      expect.objectContaining({
        from: 0,
        before: SessionWindow.getBootSessionsFrom(),
      }),
    ]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceFloor()).toBe(0);
  });
});

describe('a launch without a connection', () => {
  it('has the whole history to show, and keeps it once app open gets through', async () => {
    await launchAndClose();
    await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: true});
    await settle();

    const screen = await launch();

    expect(mockXhr).not.toHaveBeenCalled();
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceFloor()).toBe(0);

    await act(async () => {
      await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: false});
    });
    await settle();
    screen.unmount();

    expect(appOpens()).toHaveLength(1);
    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads the history again when something changed in the meantime', async () => {
    await launchAndClose();
    await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: true});
    await settle();
    const screen = await launch();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });

    await act(async () => {
      await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: false});
    });
    await settle();
    screen.unmount();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
  });
});

describe('another account on the same device', () => {
  beforeEach(() => {
    server.sessions[SOMEONE_ELSE] = {
      theirOld: {start_time: OLD.start_time + 5, note: 'theirs'},
      theirRecent: {start_time: RECENT.start_time + 5, note: 'theirs'},
    };
    server.updateID[SOMEONE_ELSE] = 3;
  });

  it('starts from nothing after a sign-out', async () => {
    await launchAndClose();
    // What `Session.cleanupSession` does to the store on a sign-out.
    await Onyx.clear(App.KEYS_TO_PRESERVE);
    await settle();
    mockUserID = SOMEONE_ELSE;

    await launchAndClose();

    expect(historyReads()).toEqual([
      expect.objectContaining({userID: SOMEONE_ELSE, from: 0}),
    ]);
    expect(await deviceSessions()).toEqual(server.sessions[SOMEONE_ELSE]);
    expect(await deviceSessions(ME)).toEqual({});
  });

  it('wipes what a sign-out has to wipe', () => {
    expect(App.KEYS_TO_PRESERVE).not.toContain(ONYXKEYS.SESSIONS_LOADED_FROM);
    expect(App.KEYS_TO_PRESERVE).not.toContain(
      ONYXKEYS.SESSIONS_HISTORY_BASELINE,
    );
    expect(App.KEYS_TO_PRESERVE).not.toContain(
      ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
    );
    expect(App.KEYS_TO_PRESERVE).not.toContain(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    expect(App.KEYS_TO_PRESERVE).not.toContain(
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
    );
  });

  it('never leans on a store the last account left behind', async () => {
    // A force-quit in the middle of signing out skips the cleanup, so the
    // next account finds the last one's sessions, floor, baseline, stored
    // updates and applied update. The first account stored update 13.
    const screen = await launch();
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.old = {start_time: OLD.start_time};
    });
    screen.unmount();
    expect(await storedUpdateRanges()).toEqual({13: 12});
    mockUserID = SOMEONE_ELSE;
    // This account's counter sits right where that stored update starts.
    server.updateID[SOMEONE_ELSE] = 12;

    await launchAndClose();

    expect(historyReads()).toEqual([
      expect.objectContaining({userID: SOMEONE_ELSE, from: 0}),
    ]);
    expect(await deviceSessions()).toEqual(server.sessions[SOMEONE_ELSE]);

    // Rebuilt for them, so from here on it is theirs to keep.
    await launchAndClose();
    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[SOMEONE_ELSE]);

    // Their own update 13 is made on another device. The first account's
    // stored update 13 must not pass for it.
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.theirOld;
    });
    await launchAndClose();
    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[SOMEONE_ELSE]);
  });

  it('reads again after an update the app skipped because of the id the last account left', async () => {
    // The applied update the first account left (12) is ahead of this
    // account's counter (3), so the app takes their next updates for old ones
    // and skips the data. Nothing is stored for them, and the history is read.
    await launchAndClose();
    mockUserID = SOMEONE_ELSE;
    await launch().then(screen => screen.unmount());
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.theirOld;
    });
    expect(await deviceSessions()).toHaveProperty('theirOld');
    expect(await storedUpdateRanges()).toEqual({});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[SOMEONE_ELSE]);
  });

  it('reads again after a write whose answer the app skipped for the same reason', async () => {
    await launchAndClose();
    mockUserID = SOMEONE_ELSE;
    const screen = await launch();
    // This account's update 4, while the app still counts 12 as applied.
    await writeHere('theirOld', {
      start_time: OLD.start_time + 5,
      drinks: {beer: 1},
    });
    screen.unmount();
    expect(await storedUpdateRanges()).toEqual({});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[SOMEONE_ELSE]);
  });

  it('reads the first account’s history again when it comes back', async () => {
    await launchAndClose();
    mockUserID = SOMEONE_ELSE;
    server.updateID[SOMEONE_ELSE] = 12;
    await launchAndClose();
    mockUserID = ME;

    await launchAndClose();

    expect(historyReads()).toEqual([
      expect.objectContaining({userID: ME, from: 0}),
    ]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});

describe('a reconnect the server answers in full', () => {
  it('replaces the whole history, so nothing the device missed is left on it', async () => {
    const screen = await launch();
    // The device fell further behind than the log reaches while it ran, so
    // the server cannot replay what it missed and sends everything.
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });
    server.updateID[ME] += 5000;
    mockXhr.mockClear();

    await act(async () => {
      App.reconnectApp(12);
    });
    await settle();
    screen.unmount();

    // With the whole history on the device it asks for all of it again.
    const [reconnect] = requests(WRITE_COMMANDS.RECONNECT_APP);
    expect(reconnect).toEqual(expect.objectContaining({sessionsFrom: 0}));
    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
    expect(await deviceFloor()).toBe(0);

    // The next launch reads below its window once more: the older sessions
    // are not left the way a snapshot brought them.
    await launchAndClose();
    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});

    // And then they are kept.
    await launchAndClose();
    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual({older: OLDER, recent: RECENT});
  });
});

describe('an app killed between two writes to storage', () => {
  const touches = (updates: OnyxUpdate[], key: OnyxKey) =>
    updates.some(update => update.key === key);
  const carriesSessions = (updates: OnyxUpdate[]) =>
    touches(updates, ONYXKEYS.CACHED_DRINKING_SESSIONS);
  const vouches = (updates: OnyxUpdate[]) =>
    touches(updates, ONYXKEYS.SESSIONS_HISTORY_BASELINE) ||
    touches(updates, ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES);

  /**
   * The app dies right after it has handed storage the first batch `isLast`
   * picks: nothing it writes after that is stored. Returns what brings the
   * next launch back to life.
   */
  function killAfter(isLast: (updates: OnyxUpdate[]) => boolean): () => void {
    const update = Onyx.update.bind(Onyx);
    let isDead = false;
    const spy = jest.spyOn(Onyx, 'update').mockImplementation(updates => {
      if (isDead) {
        return Promise.resolve();
      }
      isDead = isLast(updates);
      return update(updates);
    });
    return () => spy.mockRestore();
  }

  /** Launch, die where `isLast` says, and launch again. */
  async function launchKilledAfter(
    isLast: (updates: OnyxUpdate[]) => boolean,
  ): Promise<void> {
    const revive = killAfter(isLast);
    const screen = await launch();
    screen.unmount();
    revive();
    await launchAndClose();
  }

  it('never stores the sessions and what vouches for them in one batch', async () => {
    const batches: OnyxUpdate[][] = [];
    const update = Onyx.update.bind(Onyx);
    const spy = jest.spyOn(Onyx, 'update').mockImplementation(updates => {
      batches.push(updates);
      return update(updates);
    });
    // The other ways to write. These call through.
    const set = jest.spyOn(Onyx, 'set');
    const merge = jest.spyOn(Onyx, 'merge');
    const multiSet = jest.spyOn(Onyx, 'multiSet');
    const mergeCollection = jest.spyOn(Onyx, 'mergeCollection');

    // A rebuild with the read behind it, a write, a push, a launch that keeps
    // the history, and one that has to rebuild it.
    const screen = await launch();
    await writeHere('old', {start_time: OLD.start_time, drinks: {beer: 1}});
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.older;
    });
    screen.unmount();
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });
    await launchAndClose();
    const writtenOutsideABatch: string[] = [
      ...set.mock.calls.map(([key]) => key),
      ...merge.mock.calls.map(([key]) => key),
      ...multiSet.mock.calls.flatMap(([values]) => Object.keys(values)),
      ...mergeCollection.mock.calls.map(([collectionKey]) => collectionKey),
    ];
    [spy, set, merge, multiSet, mergeCollection].forEach(spied =>
      spied.mockRestore(),
    );

    expect(batches.filter(carriesSessions).length).toBeGreaterThan(5);
    expect(batches.filter(vouches).length).toBeGreaterThan(5);
    expect(
      batches.filter(batch => carriesSessions(batch) && vouches(batch)),
    ).toEqual([]);
    // And the batches are every write there is to the two records.
    expect(writtenOutsideABatch).not.toContain(
      ONYXKEYS.SESSIONS_HISTORY_BASELINE,
    );
    expect(writtenOutsideABatch).not.toContain(
      ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
    );
  });

  it('reads the history again when a rebuild had emptied the baseline and not replaced the sessions yet', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });

    // The floor still says the whole history is here, and `old` still is.
    await launchKilledAfter(updates =>
      touches(updates, ONYXKEYS.SESSIONS_HISTORY_BASELINE),
    );

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again when a rebuild had replaced the sessions and not vouched for them yet', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });

    await launchKilledAfter(carriesSessions);

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again when the first rebuild on the device was cut short the same way', async () => {
    await launchKilledAfter(carriesSessions);

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again when the older sessions were stored and the baseline did not say so yet', async () => {
    // The read behind app open: its sessions and the floor of 0 are stored.
    await launchKilledAfter(updates =>
      updates.some(
        update =>
          update.key === ONYXKEYS.SESSIONS_LOADED_FROM &&
          (update.value as Record<string, number>)[ME] === 0,
      ),
    );
    expect(await deviceFloor()).toBe(0);

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);

    // And with all of it stored this time, it is kept.
    await launchAndClose();
    expect(historyReads()).toEqual([]);
  });

  it('reads it again when a write’s data was stored and the record of its update was not', async () => {
    await launchAndClose();
    const screen = await launch();
    const revive = killAfter(carriesSessions);
    // The optimistic change is the batch the app dies after, so the answer's
    // data is lost along with the record. Either way no range is stored.
    await writeHere('old', {start_time: OLD.start_time, drinks: {beer: 1}});
    screen.unmount();
    revive();
    expect(await storedUpdateRanges()).toEqual({});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  describe('half way through the batch that carries the sessions and their floor', () => {
    /**
     * Of the first batch `isTorn` picks, storage holds only what `isStored`
     * picks when the app dies, and nothing the app writes after that. Returns
     * what brings the next launch back to life.
     */
    function killDuring(
      isTorn: (updates: OnyxUpdate[]) => boolean,
      isStored: (update: OnyxUpdate) => boolean,
    ): () => void {
      const update = Onyx.update.bind(Onyx);
      let isDead = false;
      const spy = jest.spyOn(Onyx, 'update').mockImplementation(updates => {
        if (isDead) {
          return Promise.resolve();
        }
        if (!isTorn(updates)) {
          return update(updates);
        }
        isDead = true;
        return update(updates.filter(isStored));
      });
      return () => spy.mockRestore();
    }

    /**
     * The next launch has no connection at first. Until app open answers,
     * nothing may say the map reaches further back than it does: the calendar
     * would show the months that are missing as alcohol-free.
     */
    async function expectNoFloorOfflineThenTheWholeHistory(): Promise<void> {
      await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: true});
      await settle();
      const screen = await launch();
      expect(mockXhr).not.toHaveBeenCalled();
      expect(await deviceFloor()).toBeUndefined();

      await act(async () => {
        await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: false});
      });
      await settle();
      screen.unmount();
      expect(historyReads()).toHaveLength(1);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);
      expect(await deviceFloor()).toBe(0);
    }

    it('drops a floor of 0 that the read stored without its sessions', async () => {
      const revive = killDuring(
        updates =>
          updates.some(
            update =>
              update.key === ONYXKEYS.SESSIONS_LOADED_FROM &&
              (update.value as Record<string, number>)[ME] === 0,
          ),
        update => update.key === ONYXKEYS.SESSIONS_LOADED_FROM,
      );
      const screen = await launch();
      screen.unmount();
      revive();
      // The floor says all of it is here. The map holds the window alone.
      expect(await deviceFloor()).toBe(0);
      expect(await deviceSessions()).toEqual({recent: RECENT});

      await expectNoFloorOfflineThenTheWholeHistory();
    });

    it('drops a floor of 0 that a rebuild left behind when it replaced the sessions', async () => {
      await launchAndClose();
      writeElsewhere(sessions => {
        // eslint-disable-next-line no-param-reassign -- the server's own copy
        delete sessions.old;
      });
      // The snapshot's batch: the map is replaced by the window, and the
      // floor it brings is not stored, so the old one of 0 stands.
      const revive = killDuring(
        updates =>
          carriesSessions(updates) &&
          touches(updates, ONYXKEYS.SESSIONS_LOADED_FROM),
        update => update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS,
      );
      const screen = await launch();
      screen.unmount();
      revive();
      expect(await deviceFloor()).toBe(0);
      expect(await deviceSessions()).toEqual({recent: RECENT});

      await expectNoFloorOfflineThenTheWholeHistory();
    });

    it('keeps a floor the baseline has on record, with no connection either', async () => {
      await launchAndClose();
      await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: true});
      await settle();
      const set = jest.spyOn(Onyx, 'set');
      const merge = jest.spyOn(Onyx, 'merge');

      const screen = await launch();
      const keysWritten = [...set.mock.calls, ...merge.mock.calls].map(
        ([key]) => key,
      );
      set.mockRestore();
      merge.mockRestore();
      // Nothing to drop, so the floor is not written at all.
      expect(keysWritten).not.toContain(ONYXKEYS.SESSIONS_LOADED_FROM);
      expect(await deviceFloor()).toBe(0);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);

      await act(async () => {
        await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: false});
      });
      await settle();
      screen.unmount();
      expect(historyReads()).toEqual([]);
    });

    it('does not put back a floor that app open replaced while the two were being read', async () => {
      await launchAndClose();
      // A friend's floor gives the cold start something to drop.
      await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[SOMEONE_ELSE]: 3000});
      await settle();

      // The check has read a floor of 0 for the user, which the baseline
      // confirms. Right before its own write lands, app open's rebuild stores
      // the floor of its window.
      const rebuiltFloor = SessionWindow.getBootSessionsFrom();
      const merge = Onyx.merge.bind(Onyx);
      const set = Onyx.set.bind(Onyx);
      let hasRebuilt = false;
      const afterTheRebuild = (write: () => Promise<void>): Promise<void> => {
        if (hasRebuilt) {
          return write();
        }
        hasRebuilt = true;
        return merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[ME]: rebuiltFloor}).then(
          write,
        );
      };
      const mergeSpy = jest
        .spyOn(Onyx, 'merge')
        .mockImplementation(((key: OnyxKey, value: never) =>
          key === ONYXKEYS.SESSIONS_LOADED_FROM
            ? afterTheRebuild(() => merge(key, value))
            : merge(key, value)) as typeof Onyx.merge);
      const setSpy = jest
        .spyOn(Onyx, 'set')
        .mockImplementation(((key: OnyxKey, value: never) =>
          key === ONYXKEYS.SESSIONS_LOADED_FROM
            ? afterTheRebuild(() => set(key, value))
            : set(key, value)) as typeof Onyx.set);

      App.resetBootstrapStateForColdLaunch();
      await settle();
      mergeSpy.mockRestore();
      setSpy.mockRestore();

      expect(hasRebuilt).toBe(true);
      expect(await deviceFloor()).toBe(rebuiltFloor);
      expect(await deviceFloor(SOMEONE_ELSE)).toBeUndefined();
    });

    it('drops a friend’s floor, as every cold start did before', async () => {
      await launchAndClose();
      await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[SOMEONE_ELSE]: 3000});
      await settle();

      await launchAndClose();

      expect(await deviceFloor(SOMEONE_ELSE)).toBeUndefined();
      expect(await deviceFloor()).toBe(0);
      expect(historyReads()).toEqual([]);
    });
  });

  it('keeps it when a launch that kept it was cut short before it took stock', async () => {
    await launchAndClose();
    const screen = await launch();
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.old = {start_time: OLD.start_time, note: 'edited elsewhere'};
    });
    screen.unmount();

    // The window is refreshed, and the baseline still says update 12. The
    // stored update 13 still shows the device holds everything.
    await launchKilledAfter(carriesSessions);

    expect(historyReads()).toEqual([]);
    expect(await storedUpdateRanges()).toEqual({});
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});

describe('data that may not match the server', () => {
  /**
   * Two writes from this device, the second one held back by the server, so
   * the first one's answer waits in memory. Returns what lets the second go.
   */
  async function writeTwiceHoldingTheSecond(): Promise<() => Promise<void>> {
    let answerSecond: () => void = () => undefined;
    let writes = 0;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command !== WRITE_COMMANDS.UPDATE_SESSION) {
        return Promise.resolve(answer(command, data));
      }
      writes += 1;
      if (writes === 1) {
        return Promise.resolve(answer(command, data));
      }
      return new Promise(resolve => {
        answerSecond = () => resolve(answer(command, data));
      });
    });
    await act(async () => {
      sendWrite('recent', {start_time: RECENT.start_time, drinks: {beer: 1}});
      sendWrite('recent', {start_time: RECENT.start_time, drinks: {beer: 2}});
    });
    await settle();
    return async () => {
      await act(async () => {
        answerSecond();
      });
      await settle();
    };
  }

  it('reads the history again after a push changed an old session ahead of an answer that still waited', async () => {
    await launchAndClose();
    const screen = await launch();
    const answerSecond = await writeTwiceHoldingTheSecond();

    // Applied at once, while the first write's older data is yet to land.
    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.old = {start_time: OLD.start_time, note: 'edited elsewhere'};
    });
    await answerSecond();
    screen.unmount();
    // Every update is stored, so the counter alone would keep the history.
    expect(await storedUpdateRanges()).toEqual({13: 12, 14: 13, 15: 14});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again after a replay of the log did the same', async () => {
    await launchAndClose();
    const screen = await launch();
    const answerSecond = await writeTwiceHoldingTheSecond();

    // The device hears of the update only when it asks for what it missed.
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.old = {start_time: OLD.start_time, note: 'edited elsewhere'};
    });
    await act(async () => {
      await App.getMissingOnyxUpdates(13, 14);
    });
    await settle();
    await answerSecond();
    screen.unmount();
    // The replay leaves no record of its own either way.
    expect(await storedUpdateRanges()).toEqual({13: 12, 15: 14});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again after an answer that carried its own update did the same', async () => {
    await launchAndClose();
    const screen = await launch();
    const answerSecond = await writeTwiceHoldingTheSecond();

    // A request that does not go through the queue, answered with the update
    // it made on the server. It is applied at once too.
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(
        command === SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION
          ? {
              jsonCode: 200,
              ...publish(sessions => {
                // eslint-disable-next-line no-param-reassign -- the server's own copy
                sessions.old = {start_time: OLD.start_time, note: 'joined'};
              }),
            }
          : answer(command, data),
      ),
    );
    await act(async () => {
      // eslint-disable-next-line rulesdir/no-api-side-effects-method -- the test needs a request that bypasses the queue
      await API.makeRequestWithSideEffects(
        SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION,
        {} as never,
      );
    });
    await settle();
    await answerSecond();
    screen.unmount();
    // Every update is stored, so the counter alone would keep the history.
    expect(await storedUpdateRanges()).toEqual({13: 12, 14: 13, 15: 14});

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('keeps it when the push changed a session every app open replaces', async () => {
    await launchAndClose();
    const screen = await launch();
    const answerSecond = await writeTwiceHoldingTheSecond();

    await pushFromElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      sessions.recent = {...sessions.recent, note: 'edited elsewhere'};
    });
    await answerSecond();
    screen.unmount();

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again after the server refused a write to an old session', async () => {
    await launchAndClose();
    const screen = await launch();
    await act(async () => {
      sendRefusedWrite();
    });
    await settle();
    expect((await deviceSessions()).old).toEqual(OLD);
    screen.unmount();

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('reads it again after a refusal that came back as an answer', async () => {
    // Not how kiroku-api refuses a write. The app rolls such an answer back
    // too, so it is held to the same rule.
    await launchAndClose();
    const screen = await launch();
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(
        command === WRITE_COMMANDS.UPDATE_SESSION
          ? {jsonCode: 400}
          : answer(command, data),
      ),
    );
    await act(async () => {
      // eslint-disable-next-line rulesdir/no-multiple-api-calls -- one write per test; the rule counts the whole describe block
      API.write(
        WRITE_COMMANDS.UPDATE_SESSION,
        {sessionID: 'old', session: {note: 'refused'}} as never,
        {
          optimisticData: [mergeSessions(ME, {old: {note: 'refused'}})],
          failureData: [mergeSessions(ME, {old: {note: OLD.note}})],
        },
      );
    });
    await settle();
    screen.unmount();
    mockXhr.mockImplementation((command: string, data: Data) =>
      Promise.resolve(answer(command, data)),
    );

    await launchAndClose();

    expect(historyReads()).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});

describe('what a response withdraws', () => {
  /**
   * Slows down every write to the baseline: it goes to storage as ever, and
   * the app is told so only when the test says. Returns what says so.
   */
  function holdBaselineWrites(): {finish: () => void; restore: () => void} {
    const held: Array<() => void> = [];
    const update = Onyx.update.bind(Onyx);
    const spy = jest.spyOn(Onyx, 'update').mockImplementation(updates => {
      const stored = update(updates);
      if (
        !updates.some(({key}) => key === ONYXKEYS.SESSIONS_HISTORY_BASELINE)
      ) {
        return stored;
      }
      return new Promise<void>(resolve => {
        held.push(() => resolve(stored));
      });
    });
    return {
      finish: () => held.splice(0).forEach(finish => finish()),
      restore: () => spy.mockRestore(),
    };
  }

  it('is stored before a rebuild replaces the sessions', async () => {
    await launchAndClose();
    writeElsewhere(sessions => {
      // eslint-disable-next-line no-param-reassign -- the server's own copy
      delete sessions.old;
    });
    const baselineWrites = holdBaselineWrites();

    // App open has answered. Its snapshot waits.
    const screen = await launch();
    expect(await deviceSessions()).toEqual({
      older: OLDER,
      old: OLD,
      recent: RECENT,
    });

    await act(async () => {
      baselineWrites.finish();
    });
    await settle();
    expect(await deviceSessions()).not.toHaveProperty('old');

    // The rebuild's own baseline and the read behind it, one after the other.
    for (let i = 0; i < 3; i++) {
      // eslint-disable-next-line no-await-in-loop -- each write follows the last
      await act(async () => {
        baselineWrites.finish();
      });
      // eslint-disable-next-line no-await-in-loop -- each write follows the last
      await settle();
    }
    baselineWrites.restore();
    screen.unmount();
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });

  it('is stored before a refused write is rolled back', async () => {
    await launchAndClose();
    const screen = await launch();
    const baselineWrites = holdBaselineWrites();

    await act(async () => {
      sendRefusedWrite();
    });
    await settle();
    // The rollback waits for the mark, and so does forgetting the write: an
    // app killed now has it to send again, and is refused again.
    const unsent = () => readOnce<unknown[]>(ONYXKEYS.PERSISTED_REQUESTS);
    expect(await unsent()).toHaveLength(1);
    expect((await deviceSessions()).old).toEqual({...OLD, note: 'refused'});

    await act(async () => {
      baselineWrites.finish();
    });
    await settle();
    baselineWrites.restore();
    screen.unmount();
    expect(await unsent()).toEqual([]);
    expect((await deviceSessions()).old).toEqual(OLD);
  });

  it('is stored before a marked read is merged, and a write made in between is not undone', async () => {
    // A read that gets a mark is not merged until the mark is in storage. A
    // write made in that time is pending when the answer is merged at last,
    // so the answer has to take the write's rebase data as of then.
    await launchAndClose();
    const screen = await launch();
    let answerWrite: () => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) =>
      command === WRITE_COMMANDS.UPDATE_SESSION
        ? new Promise(resolve => {
            answerWrite = () => resolve(answer(command, data));
          })
        : Promise.resolve(answer(command, data)),
    );
    const baselineWrites = holdBaselineWrites();

    // An own read with no stamp, carrying `old` as the server holds it.
    const asServed = {...OLD, note: 'as the server holds it'};
    let applied: Promise<unknown> = Promise.resolve();
    await act(async () => {
      applied = OnyxUpdates.apply({
        type: CONST.ONYX_UPDATE_TYPES.HTTPS,
        lastUpdateID: 0,
        previousUpdateID: 0,
        request: {
          command: READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
          data: {
            userID: ME,
            from: 0,
            before: 0,
            apiRequestType: CONST.API_REQUEST_TYPE.READ,
          },
        },
        response: ok([mergeSessions(ME, {old: asServed})]),
      });
    });
    await settle();
    expect((await deviceSessions()).old).toEqual(OLD);

    const edited = {...OLD, note: 'edited here'};
    await act(async () => {
      API.write(
        WRITE_COMMANDS.UPDATE_SESSION,
        {sessionID: 'old', session: edited} as never,
        {
          optimisticData: [mergeSessions(ME, {old: edited})],
          rebaseData: [mergeSessions(ME, {old: edited})],
        },
      );
    });
    await settle();
    await act(async () => {
      baselineWrites.finish();
      await applied;
    });
    await settle();

    expect((await deviceSessions()).old).toEqual(edited);

    baselineWrites.restore();
    await act(async () => {
      answerWrite();
    });
    await settle();
    screen.unmount();
  });

  it('does not count as stored while an earlier one is still on its way', async () => {
    // Onyx reports a write that changes nothing in its cache as done at once,
    // even while the identical write before it has not reached storage. The
    // second mark here is such a write.
    await launchAndClose();
    const screen = await launch();
    const update = Onyx.update.bind(Onyx);
    let finishFirst: () => void = () => undefined;
    let marks = 0;
    const spy = jest.spyOn(Onyx, 'update').mockImplementation(updates => {
      const stored = update(updates);
      if (
        !updates.some(({key}) => key === ONYXKEYS.SESSIONS_HISTORY_BASELINE)
      ) {
        return stored;
      }
      marks += 1;
      if (marks > 1) {
        return stored;
      }
      return new Promise<void>(resolve => {
        finishFirst = () => resolve(stored);
      });
    });
    // An own read with no stamp, which gets a mark.
    const applyOwnRead = (note: string) =>
      OnyxUpdates.apply({
        type: CONST.ONYX_UPDATE_TYPES.HTTPS,
        lastUpdateID: 0,
        previousUpdateID: 0,
        request: {
          command: READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
          data: {
            userID: ME,
            from: 0,
            before: 0,
            apiRequestType: CONST.API_REQUEST_TYPE.READ,
          },
        },
        response: ok([mergeSessions(ME, {old: {...OLD, note}})]),
      });

    let applied: Promise<unknown> = Promise.resolve();
    await act(async () => {
      applied = Promise.all([applyOwnRead('first'), applyOwnRead('second')]);
    });
    await settle();
    expect(marks).toBe(2);
    // Neither is merged: the second waits for the first one's mark as well.
    expect((await deviceSessions()).old).toEqual(OLD);

    await act(async () => {
      finishFirst();
      await applied;
    });
    await settle();
    spy.mockRestore();
    screen.unmount();
    expect((await deviceSessions()).old).toEqual({...OLD, note: 'second'});
  });

  describe('and cannot store', () => {
    /** Every write to the baseline fails. Returns what ends that. */
    function failBaselineWrites(): () => void {
      const update = Onyx.update.bind(Onyx);
      const spy = jest
        .spyOn(Onyx, 'update')
        .mockImplementation(updates =>
          updates.some(({key}) => key === ONYXKEYS.SESSIONS_HISTORY_BASELINE)
            ? Promise.reject(new Error('storage'))
            : update(updates),
        );
      return () => spy.mockRestore();
    }

    it('does not stop a snapshot, which then has nothing to vouch for it', async () => {
      const restore = failBaselineWrites();

      const screen = await launch();
      restore();
      screen.unmount();

      // App open was answered once and is done, and the history is read.
      expect(appOpens()).toHaveLength(1);
      expect(PersistedRequests.getAll()).toEqual([]);
      expect(await deviceSessions()).toEqual(server.sessions[ME]);
      expect(
        await readOnce(ONYXKEYS.SESSIONS_HISTORY_BASELINE),
      ).toBeUndefined();

      // So the next launch reads it again.
      await launchAndClose();
      expect(historyReads()).toHaveLength(1);
    });

    it('does not stop the rollback of a refused write', async () => {
      await launchAndClose();
      const screen = await launch();
      const restore = failBaselineWrites();

      await act(async () => {
        sendRefusedWrite();
      });
      await settle();
      restore();
      screen.unmount();

      expect((await deviceSessions()).old).toEqual(OLD);
    });

    it('does not stop a marked read from being merged', async () => {
      await launchAndClose();
      const screen = await launch();
      const restore = failBaselineWrites();

      // An own read with no stamp, carrying `old` as the server holds it.
      const asServed = {...OLD, note: 'as the server holds it'};
      await act(async () => {
        await OnyxUpdates.apply({
          type: CONST.ONYX_UPDATE_TYPES.HTTPS,
          lastUpdateID: 0,
          previousUpdateID: 0,
          request: {
            command: READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
            data: {
              userID: ME,
              from: 0,
              before: 0,
              apiRequestType: CONST.API_REQUEST_TYPE.READ,
            },
          },
          response: ok([mergeSessions(ME, {old: asServed})]),
        });
      });
      await settle();
      restore();
      screen.unmount();

      expect((await deviceSessions()).old).toEqual(asServed);
    });
  });
});

describe('what a read proves', () => {
  it('is judged once the snapshot before it has said what it proves', async () => {
    // Storage is slow to take the record a rebuild fills in once its snapshot
    // is stored, and the read behind app open is answered in the meantime.
    // Judged right then, the read would find a baseline that vouches for
    // nothing yet, leave its floor where it was, and the next launch would
    // read the history again.
    const held: Array<() => void> = [];
    const update = Onyx.update.bind(Onyx);
    const spy = jest.spyOn(Onyx, 'update').mockImplementation(updates => {
      const isRebuildRecord = updates.some(
        ({key, value}) =>
          key === ONYXKEYS.SESSIONS_HISTORY_BASELINE &&
          (value as {userID?: string} | null)?.userID !== undefined,
      );
      if (!isRebuildRecord) {
        return update(updates);
      }
      return new Promise<void>(resolve => {
        held.push(() => resolve(update(updates)));
      });
    });

    const screen = await launch();
    // The read has landed, with the rebuild's record still on its way.
    expect(held).toHaveLength(1);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
    expect(await deviceFloor()).toBe(0);

    await act(async () => {
      held.splice(0).forEach(store => store());
    });
    await settle();
    spy.mockRestore();
    screen.unmount();

    await launchAndClose();

    expect(historyReads()).toEqual([]);
    expect(await deviceSessions()).toEqual(server.sessions[ME]);
  });
});
