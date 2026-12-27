/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * What the morning recap stores and sends (docs/morning-recap.md, 7 and 8),
 * through the real pipeline down to the HTTP layer, which is stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {
  createDraft,
  placeAdded,
  planRecap,
  recapEnd,
  withDrink,
  withoutDrink,
} from '@libs/MorningRecap';
import type {RecapNow} from '@libs/MorningRecap';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {getDayOfSession} from '@libs/SessionDay';
import {getSessionEntries} from '@libs/SessionEntries';
import {formatTime} from '@libs/ZonedTime';
import * as DS from '@userActions/DrinkingSession';
import * as MorningRecap from '@userActions/MorningRecap';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  RecapDraft,
  RecapEndedNight,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import {buildNight, FRIDAY, SATURDAY} from '../utils/morningRecapNights';
import type {SampleNight} from '../utils/morningRecapNights';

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

let mockFlags: Record<string, boolean> = {};
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) => !!mockFlags[flag],
}));

let mockUser: {uid: string} | null = {uid: 'recap-user'};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: mockUser}),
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

let mockPushIdCounter = 0;
jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => {
    mockPushIdCounter += 1;
    return `-Nid${String(mockPushIdCounter).padStart(4, '0')}`;
  },
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

jest.setTimeout(30000);

const UID = 'recap-user';
const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};
const {ADD_ENTRY, DELETE_ENTRY, END, SET_TIMES} = CONST.SESSION_OP.TYPE;

// Each test has a session of its own: the answer of a finished save is kept.
let sessionCount = 0;
let sample: SampleNight;
let sessionId: string;
let now: RecapNow;

type SentOp = {type: string; payload: Record<string, unknown>};

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
}

function read<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: value => {
        Onyx.disconnect(connection);
        resolve((value ?? undefined) as T | undefined);
      },
    });
  });
}

const readDraft = () => read<RecapDraft>(ONYXKEYS.MORNING_RECAP_DRAFT);
const readEnded = () => read<RecapEndedNight>(ONYXKEYS.MORNING_RECAP_ENDED);
const readDone = () =>
  read<Record<string, number>>(ONYXKEYS.MORNING_RECAP_DONE);

async function readStored(): Promise<DrinkingSession | undefined> {
  const sessions = await read<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return sessions?.[UID]?.[sessionId];
}

async function setNetwork(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

/** Every session op that reached the HTTP layer, in order. */
function getSentOps(): SentOp[] {
  return mockXhr.mock.calls
    .filter(([command]) => command === WRITE_COMMANDS.SESSION_OP)
    .map(([, data]: [string, SentOp]) => data);
}

/** The times of an op, as the clock showed them. */
const at = (ts: unknown) => formatTime(Number(ts), 'Europe/Prague');

/** What reached the server, in a few words each. */
async function describeSent(): Promise<string[]> {
  await settle();
  return getSentOps().map(({type, payload}) => {
    if (type === ADD_ENTRY) {
      return `add ${String(payload.key)} ${at(payload.ts)}`;
    }
    return payload.end_time ? `${type} ${at(payload.end_time)}` : type;
  });
}

function getSentIds(): unknown[] {
  return getSentOps()
    .filter(({type}) => type === ADD_ENTRY)
    .map(({payload}) => payload.entryId);
}

/** Put the night on the device, in both copies unless told otherwise. */
async function seed(
  night: SampleNight,
  {
    stored = night.sessions.stored,
    live = night.sessions.live,
  }: Partial<SampleNight['sessions']> = {},
): Promise<void> {
  sample = night;
  sessionId = night.sessionId;
  now = night.now;
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
  await Onyx.multiSet({
    [ONYXKEYS.ONGOING_SESSION_DATA]: live ?? null,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: stored ?? {}},
  });
  await settle();
}

function getNight(drinks: string[]): SampleNight {
  sessionCount += 1;
  return buildNight({id: `night-${sessionCount}`, drinks});
}

const FIVE_DRINKS = [
  '19:35 beer',
  '20:15 beer',
  '21:00 wine',
  '22:55 wine',
  '23:50 strong_shot',
];

/** Open the recap and tap: how many drinks in the gap, how many after. */
async function openAndTap(inGap: number, after: number): Promise<RecapDraft> {
  MorningRecap.openRecapDraft(sessionId);
  await settle();
  const questions = planRecap(sample.night, undefined)?.questions ?? [];
  const gap = questions[0];
  const last = questions[questions.length - 1];
  for (let i = 0; i < inGap; i++) {
    expect(MorningRecap.addRecapDrink(gap, {key: 'beer'})).toBe('ok');
  }
  for (let i = 0; i < after; i++) {
    expect(MorningRecap.addRecapDrink(last, {key: 'wine'})).toBe('ok');
  }
  await settle();
  const draft = await readDraft();
  if (!draft) {
    throw new Error('There is no draft');
  }
  return draft;
}

/** Forget everything that isn't stored, the way a cold start does. */
async function restart(): Promise<void> {
  SequentialQueue.resetQueue();
  const [live, draft] = await Promise.all([
    read<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    readDraft(),
  ]);
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
  // The module takes a draft it doesn't have from what is stored.
  MorningRecap.discardRecapDraft();
  await settle();
  await Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, draft ?? null);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
  mockUser = {uid: UID};
  mockXhr.mockReset();
  mockXhr.mockImplementation(() =>
    Promise.resolve({jsonCode: 200, onyxData: []}),
  );
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await seed(getNight(FIVE_DRINKS));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('the draft', () => {
  it('is stored with every tap and sends nothing', async () => {
    const draft = await openAndTap(1, 2);
    MorningRecap.setRecapStep(2);
    await settle();
    expect(await readDraft()).toEqual({...draft, step: 2});
    expect(draft.added.map(({key}) => key)).toEqual(['beer', 'wine', 'wine']);
    expect(new Set(draft.added.map(({id}) => id)).size).toBe(3);
    expect(mockXhr).not.toHaveBeenCalled();
    expect(await readStored()).toEqual(sample.sessions.stored?.[sessionId]);
  });

  it('loses none of a burst of taps', async () => {
    const draft = await openAndTap(0, 25);
    expect(draft.added).toHaveLength(25);
  });

  it('goes on after a restart, and starts over for another session', async () => {
    const draft = await openAndTap(1, 1);
    await restart();
    MorningRecap.openRecapDraft(sessionId);
    await settle();
    expect(await readDraft()).toEqual(draft);
    const [first] = draft.added;
    MorningRecap.takeBackRecapDrink(first.id);
    await settle();
    expect(await readDraft()).toMatchObject({
      added: [draft.added[1]],
      takenBack: [first.id],
    });

    MorningRecap.openRecapDraft('another');
    await settle();
    expect(await readDraft()).toEqual(createDraft('another'));
  });

  it('goes on with what another tab added', async () => {
    const draft = await openAndTap(0, 2);
    const [, last] = planRecap(sample.night, undefined)?.questions ?? [];
    const theirs = withDrink(draft, {
      id: 'their-beer',
      key: 'beer',
      question: last,
    });
    await Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, theirs);
    await settle();
    expect(MorningRecap.addRecapDrink(last, {key: 'cocktail'})).toBe('ok');
    await settle();
    expect((await readDraft())?.added.map(({key}) => key)).toEqual([
      'wine',
      'wine',
      'beer',
      'cocktail',
    ]);
    // And with what it took back.
    await Onyx.set(
      ONYXKEYS.MORNING_RECAP_DRAFT,
      withoutDrink(theirs, 'their-beer'),
    );
    await settle();
    MorningRecap.setRecapStep(2);
    await settle();
    expect((await readDraft())?.added).toHaveLength(2);
  });

  it('stops at 99 units, however fast the taps come', async () => {
    const draft = await openAndTap(0, 94);
    const [, last] = planRecap(sample.night, undefined)?.questions ?? [];
    expect(MorningRecap.addRecapDrink(last, {key: 'beer'})).toBe('full');
    expect(MorningRecap.addRecapDrink(last, {key: 'small_beer'})).toBe('full');
    await settle();
    expect(await readDraft()).toEqual(draft);
  });

  it('takes no drink that counts as nothing, and none without a recap', async () => {
    const [, last] = planRecap(sample.night, undefined)?.questions ?? [];
    expect(MorningRecap.addRecapDrink(last, {key: 'beer'})).toBe('unavailable');
    await openAndTap(0, 0);
    await Onyx.merge(ONYXKEYS.PREFERENCES, {drinks_to_units: {wine: 0}});
    await settle();
    expect(MorningRecap.addRecapDrink(last, {key: 'wine'})).toBe('no-units');
  });
});

describe('save and end', () => {
  it('adds the drinks at their rough times, then ends at the last one', async () => {
    const draft = await openAndTap(1, 2);
    const result = await MorningRecap.finishRecap(draft, {
      shouldEnd: true,
      now,
    });

    expect(await describeSent()).toEqual([
      'add beer 22:00',
      'add wine 00:35',
      'add wine 01:20',
      `${SET_TIMES} 01:20`,
      `${END} 01:20`,
    ]);
    expect(getSentIds()).toEqual(draft.added.map(({id}) => id));

    // What was shown is what was saved.
    const plan = planRecap(sample.night, draft);
    if (!plan) {
      throw new Error('Nothing is logged in this night');
    }
    const end = recapEnd(plan, placeAdded(plan, draft.added, now));
    expect(result).toEqual({status: 'ended', end});
    expect(end.isAbout).toBe(true);

    const stored = await readStored();
    expect(stored).toMatchObject({ongoing: false, end_time: end.ts});
    expect(getSessionEntries(stored)).toHaveLength(8);
    expect(
      await read<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toBeUndefined();
  });

  it('with nothing added ends at the last logged drink', async () => {
    const draft = await openAndTap(0, 0);
    const result = await MorningRecap.finishRecap(draft, {
      shouldEnd: true,
      now,
    });
    expect(result).toMatchObject({status: 'ended', end: {isAbout: false}});
    expect(await describeSent()).toEqual([
      `${SET_TIMES} 23:50`,
      `${END} 23:50`,
    ]);
  });

  it('marks the session as done, forgets the draft, leaves a note', async () => {
    const draft = await openAndTap(0, 1);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    await settle();
    expect(await readDraft()).toBeUndefined();
    expect(await readDone()).toEqual({[sessionId]: now.time});
    const ended = await readEnded();
    expect(ended).toMatchObject({
      sessionId,
      isAbout: true,
      saved_at: now.time,
    });
    expect(at(ended?.end_time)).toBe('00:35');

    MorningRecap.clearRecapEndedNight();
    await settle();
    expect(await readEnded()).toBeUndefined();
  });

  it('keeps a start that was moved on this device', async () => {
    // The stored copy hears of it only with the server's answer.
    const night = getNight(FIVE_DRINKS);
    const start = night.night.start_time - 60 * 60 * 1000;
    await seed(night, {live: {...night.night, start_time: start}});
    const draft = await openAndTap(0, 0);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    await settle();
    const [setTimes] = getSentOps();
    expect(setTimes).toMatchObject({
      type: SET_TIMES,
      payload: {start_time: start},
    });
    expect(await readStored()).toMatchObject({start_time: start});
  });

  it('leaves a night from after midnight on the day it was on', async () => {
    // Started on Saturday at 01:30, which is Friday for a day that starts at 6.
    await seed(getNight(['01:30 beer', '02:10 beer']));
    const getDays = (session?: DrinkingSession) =>
      session &&
      ([0, 6] as const).map(hour =>
        getDayOfSession(session, 'Europe/Prague', hour),
      );
    expect(getDays(await readStored())).toEqual([SATURDAY, FRIDAY]);

    const draft = await openAndTap(0, 1);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    await settle();
    const stored = await readStored();
    expect(stored?.ongoing).toBe(false);
    expect(getDays(stored)).toEqual([SATURDAY, FRIDAY]);
  });

  it('saves a drink that was tapped after the draft was drawn', async () => {
    const drawn = await openAndTap(0, 1);
    const [, last] = planRecap(sample.night, undefined)?.questions ?? [];
    MorningRecap.addRecapDrink(last, {key: 'beer'});
    await MorningRecap.finishRecap(drawn, {shouldEnd: true, now});
    expect(await describeSent()).toEqual([
      'add wine 00:35',
      'add beer 01:20',
      `${SET_TIMES} 01:20`,
      `${END} 01:20`,
    ]);
  });

  it('takes no more taps once it has begun', async () => {
    const draft = await openAndTap(0, 1);
    const [, last] = planRecap(sample.night, undefined)?.questions ?? [];
    const result = MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    expect(MorningRecap.addRecapDrink(last, {key: 'beer'})).toBe('unavailable');
    MorningRecap.takeBackRecapDrink(draft.added[0].id);
    expect(await result).toMatchObject({status: 'ended'});
    expect(await describeSent()).toEqual([
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
  });

  it('sends the size and the strength', async () => {
    await openAndTap(0, 0);
    const [, last] = planRecap(sample.night, undefined)?.questions ?? [];
    MorningRecap.addRecapDrink(last, {key: 'wine', volume_ml: 150, abv: 0.13});
    await settle();
    const draft = (await readDraft()) ?? createDraft(sessionId);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    await settle();
    expect(getSentOps()[0].payload).toMatchObject({
      key: 'wine',
      count: 1,
      volume_ml: 150,
      abv: 0.13,
    });
  });

  it('drops marks that are long out of date', async () => {
    await Onyx.set(ONYXKEYS.MORNING_RECAP_DONE, {
      old: now.time - CONST.MORNING_RECAP.KEEP_DONE - 1,
      recent: now.time - CONST.MORNING_RECAP.KEEP_DONE,
    });
    await settle();
    const draft = await openAndTap(0, 0);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    await settle();
    expect(Object.keys((await readDone()) ?? {}).sort()).toEqual(
      ['recent', sessionId].sort(),
    );
  });
});

describe('the cross', () => {
  it('keeps the drinks and leaves the session running', async () => {
    const draft = await openAndTap(1, 1);
    const result = await MorningRecap.finishRecap(draft, {
      shouldEnd: false,
      now,
    });
    expect(result).toEqual({status: 'left'});
    expect(await describeSent()).toEqual(['add beer 22:00', 'add wine 00:35']);
    expect(DSUtils.getDrinkingSessionData(sessionId)?.ongoing).toBe(true);
    expect((await readStored())?.ongoing).toBe(true);
    expect(await readDraft()).toBeUndefined();
    expect(await readDone()).toEqual({[sessionId]: now.time});
    expect(await readEnded()).toBeUndefined();
  });

  it('with nothing added sends nothing', async () => {
    const draft = await openAndTap(0, 0);
    await MorningRecap.finishRecap(draft, {shouldEnd: false, now});
    expect(await describeSent()).toEqual([]);
    expect(await readDone()).toEqual({[sessionId]: now.time});
  });
});

describe('what another device did', () => {
  it('a drink only the stored copy has stays, and counts for the end', async () => {
    const all = getNight(FIVE_DRINKS);
    const entries = Object.entries(all.night.entries ?? {});
    await seed(all, {
      live: {...all.night, entries: Object.fromEntries(entries.slice(0, 4))},
    });
    const draft = await openAndTap(0, 1);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    expect(await describeSent()).toEqual([
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
    expect(getSessionEntries(await readStored())).toHaveLength(6);
  });

  it('a drink only the live copy has stays too', async () => {
    const all = getNight(FIVE_DRINKS);
    const entries = Object.entries(all.night.entries ?? {});
    await seed(all, {
      stored: {
        [all.sessionId]: {
          ...all.night,
          entries: Object.fromEntries(entries.slice(0, 4)),
        },
      },
    });
    const draft = await openAndTap(0, 0);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    expect(await describeSent()).toEqual([
      `${SET_TIMES} 23:50`,
      `${END} 23:50`,
    ]);
    expect(getSessionEntries(await readStored())).toHaveLength(5);
  });

  it('a new name and visibility are not put back', async () => {
    const night = getNight(FIVE_DRINKS);
    await seed(night, {
      stored: {
        [night.sessionId]: {
          ...night.night,
          name: 'Kuba at 30',
          visibility: 'private',
          caption: 'What a night',
        },
      },
    });
    const draft = await openAndTap(0, 0);
    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    expect(await describeSent()).toEqual([
      `${SET_TIMES} 23:50`,
      `${END} 23:50`,
    ]);
    expect(await readStored()).toMatchObject({
      name: 'Kuba at 30',
      visibility: 'private',
      caption: 'What a night',
    });
  });

  it.each<[string, () => Promise<void>, boolean]>([
    [
      'ended or closed it',
      () =>
        Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [UID]: {[sessionId]: {ongoing: false}},
        }),
      true,
    ],
    [
      'ended it, and the live copy is gone as well',
      async () => {
        await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [UID]: {[sessionId]: {ongoing: false, auto_closed: true}},
        });
        await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
      },
      true,
    ],
    [
      'deleted it',
      () =>
        Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [UID]: {[sessionId]: null},
        }),
      false,
    ],
  ])('%s: nothing is written', async (_name, change, canOpen) => {
    const draft = await openAndTap(1, 1);
    await change();
    await settle();
    const before = await readStored();
    const expected = {status: 'not-running', canOpen};
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual(expected);
    // Asking again looks again.
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: false, now}),
    ).toEqual(expected);
    expect(await describeSent()).toEqual([]);
    expect(await readStored()).toEqual(before);
    expect(await readDone()).toBeUndefined();
    expect(await readDraft()).toEqual(draft);

    MorningRecap.discardRecapDraft();
    await settle();
    expect(await readDraft()).toBeUndefined();
  });

  /** Run `change` right after the recap has added its drink. */
  function changeAfterAdding(change: () => void): void {
    const addEntry = DS.addSessionEntry;
    jest.spyOn(DS, 'addSessionEntry').mockImplementation((...args) => {
      const added = addEntry(...args);
      change();
      return added;
    });
  }

  it('ended it between the drinks and the end: the end that was shown holds', async () => {
    const draft = await openAndTap(0, 1);
    changeAfterAdding(() => {
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [UID]: {[sessionId]: {ongoing: false, end_time: now.time}},
      });
    });
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toMatchObject({status: 'ended'});
    expect(await describeSent()).toEqual([
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
  });

  it('logged a drink in that moment: the end moves with it', async () => {
    const draft = await openAndTap(0, 1);
    const ts = now.time - 60 * 60 * 1000;
    changeAfterAdding(() => {
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [UID]: {
          [sessionId]: {
            entries: {
              elsewhere: {
                ts,
                key: 'beer',
                count: 1,
                author_uid: UID,
                target_uid: UID,
                created_at: ts,
                source: 'watch',
              },
            },
          },
        },
      });
    });
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual({status: 'ended', end: {ts, isAbout: false}});
    expect((await describeSent()).at(-1)).toBe(`${END} ${at(ts)}`);
  });

  it('deleted it in that moment: it does not come back', async () => {
    const draft = await openAndTap(0, 1);
    changeAfterAdding(() => {
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [UID]: {[sessionId]: null},
      });
    });
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual({status: 'not-running', canOpen: false});
    expect(await describeSent()).toEqual(['add wine 00:35']);
    expect(await readStored()).toBeUndefined();
  });

  it('emptied the live copy in that moment: the drinks and the end are the same', async () => {
    const draft = await openAndTap(0, 1);
    changeAfterAdding(() => {
      Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
    });
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toMatchObject({status: 'ended', end: {isAbout: true}});
    expect(await describeSent()).toEqual([
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
    expect(getSessionEntries(await readStored())).toHaveLength(6);
    expect(
      await read<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toBeUndefined();
  });

  it.each<[string, Partial<DrinkingSession>]>([
    ['shared it: it is its host who ends it', {shared: true}],
    ["joined it with others': their rounds reach it", {joined_id: 'link'}],
  ])('%s, and nothing is written', async (_name, change) => {
    mockFlags.JOINED_SESSIONS = true;
    const draft = await openAndTap(0, 1);
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[sessionId]: change},
    });
    await settle();
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual({status: 'not-running', canOpen: true});
    expect(await describeSent()).toEqual([]);
  });
});

describe('a refused drink', () => {
  it('that no longer fits stops the save before anything is written', async () => {
    const draft = await openAndTap(1, 2);
    await Onyx.merge(ONYXKEYS.PREFERENCES, {drinks_to_units: {wine: 60}});
    await settle();
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual({status: 'refused', reason: 'full'});
    await Onyx.merge(ONYXKEYS.PREFERENCES, {drinks_to_units: {wine: 0}});
    await settle();
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual({status: 'refused', reason: 'no-units'});
    expect(await describeSent()).toEqual([]);
    expect(await readDraft()).toEqual(draft);
    expect(await readDone()).toBeUndefined();
    expect((await readStored())?.ongoing).toBe(true);
  });

  it('halfway through stops before the end, and the next try adds the rest', async () => {
    const draft = await openAndTap(1, 2);
    const addEntry = DS.addSessionEntry;
    let calls = 0;
    const spy = jest
      .spyOn(DS, 'addSessionEntry')
      .mockImplementation((...args) => {
        calls += 1;
        return calls === 2 ? undefined : addEntry(...args);
      });
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual({status: 'refused', reason: 'unavailable'});
    expect(await describeSent()).toEqual(['add beer 22:00']);
    expect(await readDone()).toBeUndefined();
    expect(await readDraft()).toEqual(draft);
    spy.mockRestore();

    await MorningRecap.finishRecap(draft, {shouldEnd: true, now});
    expect(await describeSent()).toEqual([
      'add beer 22:00',
      'add wine 00:35',
      'add wine 01:20',
      `${SET_TIMES} 01:20`,
      `${END} 01:20`,
    ]);
    expect(getSessionEntries(await readStored())).toHaveLength(8);
  });

  it('signed out, without ops or without preferences', async () => {
    const draft = await openAndTap(0, 1);
    const refused = {status: 'refused', reason: 'unavailable'};
    const finish = () =>
      MorningRecap.finishRecap(draft, {shouldEnd: true, now});

    mockUser = null;
    expect(await finish()).toEqual(refused);
    mockUser = {uid: UID};
    mockFlags = {SESSION_OPS: false, SESSIONS_V2_SCHEMA: true};
    expect(await finish()).toEqual(refused);
    mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
    await Onyx.set(ONYXKEYS.PREFERENCES, null);
    await settle();
    expect(await finish()).toEqual(refused);
    expect(await describeSent()).toEqual([]);
  });
});

describe('a save that runs twice', () => {
  it('sends everything once for two quick taps', async () => {
    const draft = await openAndTap(1, 1);
    const [first, second] = await Promise.all([
      MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
      MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ]);
    expect(second).toEqual(first);
    // And for one that comes after the first is through.
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toEqual(first);
    expect(await describeSent()).toEqual([
      'add beer 22:00',
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
  });

  it('ends a session whose recap was left before', async () => {
    const draft = await openAndTap(0, 1);
    await MorningRecap.finishRecap(draft, {shouldEnd: false, now});
    expect(
      await MorningRecap.finishRecap(draft, {shouldEnd: true, now}),
    ).toMatchObject({status: 'ended'});
    expect(await describeSent()).toEqual([
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
  });

  it.each<[string, number]>([
    ['the first drink', 1],
    ['every drink', 3],
  ])(
    'closed after %s got in: only the rest is added, and nothing counts twice',
    async (_name, count) => {
      const draft = await openAndTap(1, 2);
      placeAdded(
        planRecap(sample.night, draft) ?? (undefined as never),
        draft.added,
        now,
      )
        .slice(0, count)
        .forEach(({id, ts, key}) =>
          DS.addSessionEntry(sessionId, {
            entryId: id,
            ts,
            drinkKey: key,
            drinksToUnits: DRINKS_TO_UNITS,
          }),
        );
      await settle();
      await restart();
      // All of them together reach the limit exactly: one counted a second time
      // would pass it.
      await Onyx.merge(ONYXKEYS.PREFERENCES, {
        drinks_to_units: {wine: (99 - 4) / 4, beer: 1, strong_shot: 1},
      });
      await settle();

      const result = await MorningRecap.finishRecap(
        (await readDraft()) ?? draft,
        {shouldEnd: true, now},
      );
      expect(result).toMatchObject({status: 'ended'});
      expect(await describeSent()).toEqual([
        'add beer 22:00',
        'add wine 00:35',
        'add wine 01:20',
        `${SET_TIMES} 01:20`,
        `${END} 01:20`,
      ]);
      expect(getSentIds()).toEqual(draft.added.map(({id}) => id));
      expect(getSessionEntries(await readStored())).toHaveLength(8);
    },
  );

  it('removes a drink that got in and was then taken back', async () => {
    const draft = await openAndTap(0, 1);
    const [wine] = draft.added;
    DS.addSessionEntry(sessionId, {
      entryId: wine.id,
      ts: sample.night.start_time,
      drinkKey: 'wine',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    await restart();
    MorningRecap.takeBackRecapDrink(wine.id);
    await settle();
    const taken = (await readDraft()) ?? draft;
    expect(taken.added).toEqual([]);
    const result = await MorningRecap.finishRecap(taken, {
      shouldEnd: true,
      now,
    });
    expect(result).toMatchObject({status: 'ended', end: {isAbout: false}});
    expect((await describeSent()).slice(1)).toEqual([
      DELETE_ENTRY,
      `${SET_TIMES} 23:50`,
      `${END} 23:50`,
    ]);
    expect(getSessionEntries(await readStored())).toHaveLength(5);
  });
});

describe('without a connection', () => {
  it('everything waits in order, also over a restart', async () => {
    const draft = await openAndTap(1, 1);
    await setNetwork(true);
    const result = await MorningRecap.finishRecap(draft, {
      shouldEnd: true,
      now,
    });
    expect(result).toMatchObject({status: 'ended'});
    expect(await describeSent()).toEqual([]);
    const getQueued = () =>
      PersistedRequests.getAll().map(
        ({data}) => (data as {type?: string} | undefined)?.type,
      );
    expect(getQueued()).toEqual([ADD_ENTRY, ADD_ENTRY, SET_TIMES, END]);
    // On this device the night is over already.
    expect(await readStored()).toMatchObject({ongoing: false});

    SequentialQueue.resetQueue();
    DSUtils.clearOngoingSessionCache();
    await settle();
    expect(getQueued()).toEqual([ADD_ENTRY, ADD_ENTRY, SET_TIMES, END]);
    await setNetwork(false);
    SequentialQueue.flush();
    expect(await describeSent()).toEqual([
      'add beer 22:00',
      'add wine 00:35',
      `${SET_TIMES} 00:35`,
      `${END} 00:35`,
    ]);
  });
});
