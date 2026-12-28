/**
 * What the session replay keeps on the device (docs/session-replay.md, 3):
 * the sessions it has played, for each user, and the switch in Preferences.
 */
import Onyx from 'react-native-onyx';
import {
  markSessionReplayPlayed,
  setSessionReplayAutoplay,
} from '@userActions/SessionReplay';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SessionReplayPlayed} from '@src/types/onyx';
import settleTurns from '../utils/settleTurns';

const {PLAYED_LIMIT} = CONST.SESSION_REPLAY;
const ME = 'me';

function read<TValue>(
  key:
    | typeof ONYXKEYS.SESSION_REPLAY_PLAYED
    | typeof ONYXKEYS.SESSION_REPLAY_AUTOPLAY,
): Promise<TValue | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value as TValue | undefined);
      },
    });
  });
}

const readPlayed = () =>
  read<SessionReplayPlayed>(ONYXKEYS.SESSION_REPLAY_PLAYED);

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  await Onyx.clear();
  await settleTurns(3);
});

describe('markSessionReplayPlayed', () => {
  it('remembers when a session played, for the user who saw it', async () => {
    markSessionReplayPlayed(ME, 'ann_s1', 1000);
    await settleTurns(3);
    markSessionReplayPlayed('bob', 'ann_s2', 2000);
    await settleTurns(3);

    expect(await readPlayed()).toEqual({
      [ME]: {ann_s1: 1000},
      bob: {ann_s2: 2000},
    });
  });

  it('keeps the first time a session played', async () => {
    markSessionReplayPlayed(ME, 'ann_s1', 1000);
    await settleTurns(3);
    markSessionReplayPlayed(ME, 'ann_s1', 5000);
    await settleTurns(3);

    expect(await readPlayed()).toEqual({[ME]: {ann_s1: 1000}});
  });

  it('forgets the ones played longest ago past the limit', async () => {
    const full = Object.fromEntries(
      Array.from({length: PLAYED_LIMIT}, (_, index) => [
        `ann_s${index}`,
        // Not in the order they were played, so the times decide.
        index === 7 ? 1 : 1000 + index,
      ]),
    );
    await Onyx.multiSet({
      [ONYXKEYS.SESSION_REPLAY_PLAYED]: {[ME]: full, bob: {ann_s7: 1}},
    });
    await settleTurns(3);

    markSessionReplayPlayed(ME, 'ann_new', 9000);
    await settleTurns(3);

    const played = await readPlayed();
    expect(Object.keys(played?.[ME] ?? {})).toHaveLength(PLAYED_LIMIT);
    expect(played?.[ME]?.ann_new).toBe(9000);
    expect(played?.[ME]?.ann_s7).toBeUndefined();
    expect(played?.[ME]?.ann_s0).toBe(1000);
    // Another user's list is their own.
    expect(played?.bob).toEqual({ann_s7: 1});
  });
});

describe('setSessionReplayAutoplay', () => {
  it('keeps the choice, which is on until somebody turns it off', async () => {
    expect(
      await read<boolean>(ONYXKEYS.SESSION_REPLAY_AUTOPLAY),
    ).toBeUndefined();

    setSessionReplayAutoplay(false);
    await settleTurns(3);
    expect(await read<boolean>(ONYXKEYS.SESSION_REPLAY_AUTOPLAY)).toBe(false);

    setSessionReplayAutoplay(true);
    await settleTurns(3);
    expect(await read<boolean>(ONYXKEYS.SESSION_REPLAY_AUTOPLAY)).toBe(true);
  });
});
