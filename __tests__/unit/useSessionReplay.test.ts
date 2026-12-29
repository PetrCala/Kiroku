/**
 * `useSessionReplay` (docs/session-replay.md, 3 and 4.5): when a session's
 * night plays by itself, every reason it doesn't, what `replay()` and
 * `finish()` do, and that a block keeps its drive once it has one. The clock is
 * held at its start here until a test lets the play land, so a play can be
 * looked at while it runs. What the hook does while storage is still being
 * read is in useSessionReplayStorage.test.ts.
 */
import {act, renderHook} from '@testing-library/react-native';
import type React from 'react';
import isEqual from 'lodash/isEqual';
import Onyx from 'react-native-onyx';
import {Easing} from 'react-native-reanimated';
import type * as Reanimated from 'react-native-reanimated';
import useSessionReplay from '@hooks/useSessionReplay';
import type {
  SessionReplay,
  UseSessionReplayParams,
} from '@hooks/useSessionReplay';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFeedItemId} from '@libs/SessionFeed';
import type {SessionNumbers} from '@libs/SessionNumbers';
import {getNightReplayTimeline} from '@libs/SessionReplay/night';
import {
  markSessionReplayPlayed,
  setSessionReplayAutoplay,
} from '@userActions/SessionReplay';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SessionReplayPlayed} from '@src/types/onyx';
import {beers, night, OWNER} from '../utils/sessionNights';
import settleTurns from '../utils/settleTurns';
import {
  at,
  numbersOf,
  PUB_QUIZ,
  timedNightOf,
  timedSession,
} from '../utils/timedNights';

type HeldPlay = {
  toValue: number;
  config: {duration?: number; easing?: unknown};
  land: () => void;
};

/** Every play the clock was started for, oldest first. */
const mockPlays: HeldPlay[] = [];
let mockIsReducedMotion = false;
const mockCancelAnimation = jest.fn();

jest.mock('react-native-reanimated', () => {
  const {useRef} = jest.requireActual<typeof React>('react');
  const reanimated = jest.requireActual<typeof Reanimated>(
    'react-native-reanimated/mock',
  );
  return {
    ...reanimated,
    // The library's mock hands out a new shared value on every render.
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
    useReducedMotion: () => mockIsReducedMotion,
    // The library's mock has one function for every easing.
    Easing: {...reanimated.Easing, linear: (value: number) => value},
    // The library's mock is at the end at once. This one stays at the start
    // until the test lets the play land.
    withTiming: (
      toValue: number,
      config: HeldPlay['config'],
      callback?: (finished?: boolean) => void,
    ) => {
      mockPlays.push({toValue, config, land: () => callback?.(true)});
      return 0;
    },
    cancelAnimation: (value: unknown) => {
      mockCancelAnimation(value);
    },
  };
});

const ME = 'me';
const SESSION_ID = 'session-1';
const ITEM_ID = getFeedItemId(OWNER, SESSION_ID);

/** Three beers: three blocks, a play of 640 ms. */
const THREE = beers(3);
/** Where the clock of a block at rest stands: past the end of any play. */
const REST = CONST.SESSION_REPLAY.PLAY_MAX;

function readPlayed(): Promise<SessionReplayPlayed | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.SESSION_REPLAY_PLAYED,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

async function setFlag(isOn: boolean): Promise<void> {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        // eslint-disable-next-line @typescript-eslint/naming-convention -- the config's own key
        feature_flags: {SESSION_REPLAY: isOn},
      },
    });
  });
  await settleTurns(3);
}

/** The device remembers that this user saw the session play, long ago. */
async function setPlayed(userID: string = ME): Promise<void> {
  act(() => markSessionReplayPlayed(userID, ITEM_ID, 1));
  await settleTurns(3);
}

type Props = Pick<
  UseSessionReplayParams,
  'numbers' | 'night' | 'photos' | 'isReady'
>;

/** Whether two nights have the same blocks and counts, at other times. */
function isOnlyMoved(
  a: {numbers: SessionNumbers},
  b: {numbers: SessionNumbers},
): boolean {
  return (
    a.numbers.units === b.numbers.units &&
    isEqual(a.numbers.drinkBlocks, b.numbers.drinkBlocks) &&
    isEqual(a.numbers.drinkCounts, b.numbers.drinkCounts) &&
    !isEqual(a.numbers.blockTimes, b.numbers.blockTimes)
  );
}

async function render(initialProps: Partial<Props> = {}) {
  const view = renderHook(
    ({numbers, night: timed, photos, isReady}: Props) =>
      useSessionReplay({
        sessionId: SESSION_ID,
        ownerID: OWNER,
        numbers,
        night: timed,
        photos,
        isReady,
      }),
    {initialProps: {numbers: THREE, isReady: true, ...initialProps}},
  );
  await settleTurns(3);
  return {
    ...view,
    update: async (props: Partial<Props>) => {
      view.rerender({numbers: THREE, isReady: true, ...props});
      await settleTurns(3);
    },
  };
}

/**
 * Lets a play reach its end: the running one, or the one named. The clock
 * says so from the UI thread, which the mock turns into a microtask.
 */
async function land(play: HeldPlay | undefined = mockPlays.at(-1)) {
  await act(async () => {
    play?.land();
    await Promise.resolve();
  });
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  mockPlays.length = 0;
  mockIsReducedMotion = false;
  mockCancelAnimation.mockClear();
  await act(async () => {
    await Onyx.clear();
  });
  act(() => {
    FeatureFlags.setAccountID(ME);
  });
  await setFlag(true);
});

afterEach(() => {
  act(() => {
    FeatureFlags.setAccountID(null);
  });
});

describe('useSessionReplay', () => {
  type Result = ReturnType<typeof useSessionReplay>;

  /**
   * The block is at rest: nothing runs or waits, and a drive it has kept
   * stands at the end. A block that never had one has none.
   */
  function expectAtRest(result: Result) {
    expect(result.isPlaying).toBe(false);
    expect(result.drive?.time.get() ?? REST).toBe(REST);
  }

  it('is off in every build until somebody turns the flag on', () => {
    expect(CONST.FEATURES.SESSION_REPLAY).toBe(false);
    expect(Object.keys(CONST.INTERNAL_BUILD_FEATURES)).not.toContain(
      'SESSION_REPLAY',
    );
  });

  describe('a session opened for the first time', () => {
    it('holds the block empty while the page arrives, then plays once', async () => {
      const view = await render({isReady: false});

      // The block is drawn from the clock at 0 from its first frame.
      expect(view.result.current.drive?.time.get()).toBe(0);
      expect(view.result.current.drive?.timeline.duration).toBe(640);
      expect(view.result.current.isPlaying).toBe(true);
      expect(view.result.current.canReplay).toBe(true);
      expect(mockPlays).toHaveLength(0);

      await view.update({isReady: true});

      expect(view.result.current.isPlaying).toBe(true);
      expect(view.result.current.drive?.timeline.duration).toBe(640);
      expect(mockPlays).toHaveLength(1);

      await land();

      expectAtRest(view.result.current);
      expect(mockPlays).toHaveLength(1);
    });

    it('runs the clock evenly from 0 to the end of the timeline', async () => {
      await render();

      expect(mockPlays).toHaveLength(1);
      expect(mockPlays.at(0)?.toValue).toBe(640);
      expect(mockPlays.at(0)?.config).toEqual({
        duration: 640,
        easing: Easing.linear,
      });
    });

    it('keeps one drive from the empty frame to the block at rest', async () => {
      const view = await render({isReady: false});
      const held = view.result.current.drive;

      await view.update({isReady: true});
      expect(view.result.current.drive).toBe(held);

      // The same views go on drawing the block when the play has ended.
      await land();
      expect(view.result.current.drive).toBe(held);
      expect(held?.time.get()).toBe(REST);
    });

    it('remembers on the device that the session was played, for this user', async () => {
      await render({isReady: false});
      expect((await readPlayed())?.[ME]?.[ITEM_ID]).toBeUndefined();

      const before = Date.now();
      await render();

      const played = await readPlayed();
      expect(Object.keys(played ?? {})).toEqual([ME]);
      expect(Object.keys(played?.[ME] ?? {})).toEqual([ITEM_ID]);
      expect(played?.[ME]?.[ITEM_ID]).toBeGreaterThanOrEqual(before);
    });

    it('waits for the session before it decides anything', async () => {
      const view = await render({numbers: undefined, isReady: false});

      expect(view.result.current.drive).toBeUndefined();
      expect(view.result.current.canReplay).toBe(false);
      expect(view.result.current.isPlaying).toBe(false);

      await view.update({numbers: THREE, isReady: true});

      expect(view.result.current.isPlaying).toBe(true);
      expect(mockPlays).toHaveLength(1);
    });
  });

  describe('does not play', () => {
    async function expectNoPlay(numbers: SessionNumbers = THREE) {
      const view = await render({numbers});

      expect(view.result.current.drive).toBeUndefined();
      expect(view.result.current.isPlaying).toBe(false);
      expect(view.result.current.canReplay).toBe(false);

      // Nor on a tap.
      act(() => view.result.current.replay());
      await settleTurns(3);

      expect(view.result.current.drive).toBeUndefined();
      expect(view.result.current.isPlaying).toBe(false);
      expect(mockPlays).toHaveLength(0);
      expect((await readPlayed())?.[ME]).toBeUndefined();
    }

    it('with the flag off', async () => {
      await setFlag(false);

      await expectNoPlay();
    });

    it('with the switch in Preferences off', async () => {
      await act(async () => {
        setSessionReplayAutoplay(false);
      });
      await settleTurns(3);

      await expectNoPlay();
    });

    it('with Reduce Motion on', async () => {
      mockIsReducedMotion = true;

      await expectNoPlay();
    });

    it('a night of one block', async () => {
      await expectNoPlay(beers(1));
    });

    it('a blackout', async () => {
      await expectNoPlay(
        night([['beer'], ['beer'], ['beer']], {blackout: true}),
      );
    });

    it('by itself, a session that was played on this device before', async () => {
      await setPlayed();

      const view = await render();

      expectAtRest(view.result.current);
      expect(mockPlays).toHaveLength(0);
      // A tap on the number still plays it.
      expect(view.result.current.canReplay).toBe(true);
    });

    it('by itself, once the block has been drawn at rest', async () => {
      await setFlag(false);
      const view = await render();
      expect(view.result.current.drive).toBeUndefined();

      await setFlag(true);

      // A full strip never empties by itself.
      expect(view.result.current.drive).toBeUndefined();
      expect(view.result.current.isPlaying).toBe(false);
      expect(mockPlays).toHaveLength(0);
      expect(view.result.current.canReplay).toBe(true);
    });

    it('by itself, when it turns out played while the page still arrives', async () => {
      const view = await render({isReady: false});
      const held = view.result.current.drive;
      expect(held?.time.get()).toBe(0);

      await setPlayed();
      await view.update({isReady: true});

      // Empty, then full: the block keeps its drive and rests.
      expect(view.result.current.drive?.time).toBe(held?.time);
      expectAtRest(view.result.current);
      expect(held?.time.get()).toBe(REST);
      expect(mockPlays).toHaveLength(0);
    });
  });

  it('plays for one user a session another user of the device has played', async () => {
    await setPlayed('somebodyElse');

    const view = await render();

    expect(view.result.current.isPlaying).toBe(true);
    expect(mockPlays).toHaveLength(1);
    expect((await readPlayed())?.[ME]?.[ITEM_ID]).toBeDefined();
  });

  describe('replay()', () => {
    it('plays a page at rest again, from empty', async () => {
      const view = await render();
      await land();
      expectAtRest(view.result.current);

      act(() => view.result.current.replay());
      await settleTurns(3);

      expect(view.result.current.isPlaying).toBe(true);
      expect(view.result.current.drive?.time.get()).toBe(0);
      expect(view.result.current.drive?.timeline.duration).toBe(640);
      expect(mockPlays).toHaveLength(2);

      await land();

      expectAtRest(view.result.current);
    });

    it('plays a session that opened settled', async () => {
      await setPlayed();
      const view = await render();

      act(() => view.result.current.replay());
      await settleTurns(3);

      expect(view.result.current.isPlaying).toBe(true);
      expect(view.result.current.drive?.time.get()).toBe(0);
      expect(mockPlays).toHaveLength(1);
      // The first time it played is the one that is kept.
      expect((await readPlayed())?.[ME]?.[ITEM_ID]).toBe(1);
    });

    it('does nothing during a play', async () => {
      const view = await render();
      const running = view.result.current.drive;

      act(() => view.result.current.replay());
      await settleTurns(3);

      expect(view.result.current.drive).toBe(running);
      expect(mockPlays).toHaveLength(1);
    });

    it('does nothing while the page still arrives', async () => {
      const view = await render({isReady: false});

      act(() => view.result.current.replay());
      await settleTurns(3);

      expect(view.result.current.drive?.time.get()).toBe(0);
      expect(mockPlays).toHaveLength(0);
    });
  });

  describe('finish()', () => {
    it('ends a play in its end state at once', async () => {
      const view = await render();
      const time = view.result.current.drive?.time;
      expect(time?.get()).toBe(0);

      act(() => view.result.current.finish());

      expectAtRest(view.result.current);
      // Whatever draws from the clock draws the end from this frame on.
      expect(time?.get()).toBe(REST);
      expect(view.result.current.drive?.time).toBe(time);
      expect(mockCancelAnimation).toHaveBeenCalledWith(time);
    });

    it('does nothing on a page at rest', async () => {
      const view = await render();
      await land();
      const cancelled = mockCancelAnimation.mock.calls.length;

      act(() => view.result.current.finish());

      expectAtRest(view.result.current);
      expect(mockCancelAnimation).toHaveBeenCalledTimes(cancelled);
    });

    it('leaves the page ready for the next tap', async () => {
      const view = await render();
      act(() => view.result.current.finish());

      act(() => view.result.current.replay());
      await settleTurns(3);

      expect(view.result.current.isPlaying).toBe(true);
      expect(mockPlays).toHaveLength(2);
    });

    it('is still the end when the cut clock reports back', async () => {
      const view = await render();
      act(() => view.result.current.finish());
      act(() => view.result.current.replay());
      await settleTurns(3);

      // The first play's clock answers late, after the second began.
      await land(mockPlays.at(0));

      expect(view.result.current.isPlaying).toBe(true);
      expect(view.result.current.drive?.time.get()).toBe(0);
    });

    it('settles a page that still waits, and the night stays unplayed', async () => {
      const view = await render({isReady: false});
      const time = view.result.current.drive?.time;
      expect(view.result.current.isPlaying).toBe(true);

      act(() => view.result.current.finish());

      expectAtRest(view.result.current);
      expect(time?.get()).toBe(REST);

      // The page arriving afterwards starts nothing.
      await view.update({isReady: true});

      expectAtRest(view.result.current);
      expect(mockPlays).toHaveLength(0);
      // It never began, so the next time the page opens it plays.
      expect((await readPlayed())?.[ME]).toBeUndefined();

      // And a tap plays it now.
      act(() => view.result.current.replay());
      await settleTurns(3);
      expect(mockPlays).toHaveLength(1);
      expect((await readPlayed())?.[ME]?.[ITEM_ID]).toBeDefined();
    });
  });

  describe('a play that something changes under', () => {
    it('ends when the night gets another drink, and rests on the new night', async () => {
      const view = await render();
      expect(view.result.current.isPlaying).toBe(true);

      await view.update({numbers: beers(4)});

      expectAtRest(view.result.current);
      expect(view.result.current.drive?.timeline.steps).toHaveLength(4);
      expect(mockPlays).toHaveLength(1);
    });

    it('goes on when the same night comes in again', async () => {
      const view = await render();
      const running = view.result.current.drive;

      await view.update({numbers: beers(3)});

      expect(view.result.current.isPlaying).toBe(true);
      expect(view.result.current.drive).toBe(running);
      expect(mockPlays).toHaveLength(1);
    });

    it('ends when the flag is turned off', async () => {
      const view = await render();
      expect(view.result.current.isPlaying).toBe(true);

      await setFlag(false);

      expect(view.result.current.isPlaying).toBe(false);
      expect(view.result.current.drive).toBeUndefined();
      expect(view.result.current.canReplay).toBe(false);
    });

    describe('on a timed night', () => {
      const QUIZ = timedSession(PUB_QUIZ);
      const timed = (session = QUIZ) => ({
        numbers: numbersOf(session),
        night: timedNightOf(session),
      });
      // The same drinks, the beer of 22:25 ten minutes later: the same
      // blocks and counts at other times.
      const MOVED = timedSession(
        PUB_QUIZ.map(([drink, time]) =>
          time === '22:25' ? [drink, '22:35'] : [drink, time],
        ),
      );

      describe('with photos', () => {
        const ONE = {id: 'p1', ts: at('20:15')};
        const TWO = {id: 'p2', ts: at('21:40')};
        const idsOf = (current: SessionReplay) =>
          current.drive?.timeline.photos?.map(({id}) => id);

        it("has the ones on the night in the play's timeline", async () => {
          const view = await render({...timed(), photos: [ONE, TWO]});
          expect(view.result.current.isPlaying).toBe(true);
          expect(idsOf(view.result.current)).toEqual(['p1', 'p2']);
        });

        it('ends when one on the night comes or goes', async () => {
          const view = await render({...timed(), photos: [ONE]});
          expect(view.result.current.isPlaying).toBe(true);

          await view.update({...timed(), photos: [ONE, TWO]});

          expectAtRest(view.result.current);
          expect(idsOf(view.result.current)).toEqual(['p1', 'p2']);
          expect(mockPlays).toHaveLength(1);
        });

        it('goes on when one off the night comes, or the same ones come again', async () => {
          const nextDay = {id: 'p3', ts: at('01:10') + 9 * 60 * 60 * 1000};
          const view = await render({...timed(), photos: [ONE, TWO]});

          await view.update({...timed(), photos: [{...ONE}, TWO, nextDay]});

          expect(view.result.current.isPlaying).toBe(true);
          expect(mockPlays).toHaveLength(1);
        });

        it('has none on a plain night', async () => {
          const view = await render({photos: [ONE, TWO]});
          expect(view.result.current.isPlaying).toBe(true);
          expect(view.result.current.drive?.timeline).not.toHaveProperty(
            'photos',
          );
        });
      });

      it('ends when a drink gets another time, and rests on the new night', async () => {
        const view = await render(timed());
        expect(view.result.current.isPlaying).toBe(true);
        expect(isOnlyMoved(timed(), timed(MOVED))).toBe(true);

        await view.update(timed(MOVED));

        expectAtRest(view.result.current);
        expect(view.result.current.drive?.timeline.night?.groups).toEqual(
          getNightReplayTimeline(timed(MOVED).numbers, timed(MOVED).night)
            ?.night?.groups,
        );
        expect(mockPlays).toHaveLength(1);
      });

      it('ends when the night is no longer timed, and rests on a plain one', async () => {
        const view = await render(timed());
        expect(view.result.current.isPlaying).toBe(true);

        await view.update({numbers: timed().numbers, night: undefined});

        expectAtRest(view.result.current);
        expect(view.result.current.drive?.timeline.night).toBeUndefined();
        expect(mockPlays).toHaveLength(1);
      });

      it('ends when only the timezone changes, and rests on the night told there', async () => {
        const view = await render(timed());
        expect(view.result.current.isPlaying).toBe(true);
        const prague = timed(
          timedSession(PUB_QUIZ, {timezone: 'Europe/Prague'}),
        );
        expect(prague.numbers).toEqual(timed().numbers);

        await view.update(prague);

        expectAtRest(view.result.current);
        expect(view.result.current.drive?.timeline.night?.timezone).toBe(
          'Europe/Prague',
        );
        expect(mockPlays).toHaveLength(1);
      });

      it('goes on when the same night comes in again', async () => {
        const view = await render(timed());
        const running = view.result.current.drive;

        await view.update(timed(timedSession(PUB_QUIZ)));

        expect(view.result.current.isPlaying).toBe(true);
        expect(view.result.current.drive).toBe(running);
        expect(mockPlays).toHaveLength(1);
      });
    });

    it('ends when the session is gone', async () => {
      const view = await render();

      await view.update({numbers: undefined, isReady: false});

      expect(view.result.current.isPlaying).toBe(false);
      expect(view.result.current.drive).toBeUndefined();
    });
  });

  describe('a block at rest that keeps its drive', () => {
    it('draws a longer night whole when one comes in', async () => {
      const view = await render();
      await land();
      const time = view.result.current.drive?.time;

      // Five blocks play for 800 ms, longer than the play that has ended.
      await view.update({numbers: beers(5)});

      expect(view.result.current.drive?.time).toBe(time);
      expect(view.result.current.drive?.timeline.duration).toBe(800);
      expectAtRest(view.result.current);
      expect(mockPlays).toHaveLength(1);
    });

    it('gives the drive up when the night can no longer be played', async () => {
      const view = await render();
      await land();

      await view.update({numbers: beers(1)});

      expect(view.result.current.drive).toBeUndefined();
      expect(view.result.current.canReplay).toBe(false);
    });
  });
});
