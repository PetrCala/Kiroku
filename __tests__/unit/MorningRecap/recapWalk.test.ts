/**
 * The walk through the morning recap: which screen follows which, what plays in
 * between and for how long. The timers around it are `useRecapWalk.test.tsx`.
 */
import {
  canStepBack,
  fitWalk,
  getNextWalk,
  getReplayBeat,
  getReplayDelay,
  getWalkNight,
  REPLAY_BEAT_MS,
  REPLAY_TOTAL_MS,
  startWalk,
} from '@components/MorningRecap/recapWalk';
import type {
  RecapWalkAction,
  RecapWalkNight,
  RecapWalkState,
} from '@components/MorningRecap/recapWalk';
import {getSummaryStep, planRecap} from '@libs/MorningRecap';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

function getNight(name: keyof typeof SAMPLE_NIGHTS): RecapWalkNight {
  const plan = planRecap(SAMPLE_NIGHTS[name].night, undefined);
  if (!plan) {
    throw new Error('The sample night has drinks');
  }
  expect(getSummaryStep(plan)).toBe(plan.questions.length + 1);
  return getWalkNight(plan);
}

// 19:35, 20:15, 21:00 | 22:55, 23:50 |
const NIGHT = getNight('fiveDrinks');
const ONE_BEER = getNight('oneBeer');

const NEXT: RecapWalkAction = {type: 'next', canPlay: true};
const NEXT_AT_ONCE: RecapWalkAction = {type: 'next', canPlay: false};
const PLAY: RecapWalkAction = {type: 'play'};
const BACK: RecapWalkAction = {type: 'back'};
const JUMP: RecapWalkAction = {type: 'jump'};
const SKIP: RecapWalkAction = {type: 'skip'};

function walk(
  night: RecapWalkNight,
  actions: RecapWalkAction[],
  from: RecapWalkState = startWalk(night),
): RecapWalkState {
  return actions.reduce(
    (state, action) => getNextWalk(state, action, night),
    from,
  );
}

/** Where a walk is. */
const show = ({step, group, playing}: RecapWalkState) => ({
  step,
  group,
  isPlaying: !!playing,
});

/** Plays to the end. Gives the groups shown and the time it all took. */
function playOut(night: RecapWalkNight, from: RecapWalkState) {
  let state = from;
  let time = 0;
  const groups = [state.group];
  for (;;) {
    const delay = getReplayDelay(state, night);
    if (delay === undefined) {
      return {state, time, groups};
    }
    time += delay;
    state = getNextWalk(state, PLAY, night);
    if (state.playing) {
      groups.push(state.group);
    }
  }
}

describe('the steps', () => {
  it('knows which group each question comes after', () => {
    expect(NIGHT).toEqual({groupCount: 5, questionGroups: [2, 4]});
    expect(ONE_BEER).toEqual({groupCount: 1, questionGroups: [0]});
  });

  it('starts on the first drink', () => {
    expect(startWalk(NIGHT)).toMatchObject({step: 0, group: 0});
    expect(canStepBack(startWalk(NIGHT))).toBe(false);
  });

  it('goes through the questions to the summary without a replay', () => {
    let state = startWalk(NIGHT);
    const seen = [1, 2, 3].map(() => {
      state = getNextWalk(state, NEXT_AT_ONCE, NIGHT);
      return [state.step, state.group];
    });
    expect(seen).toEqual([
      [1, 2],
      [2, 4],
      [3, 4],
    ]);
    // There's nothing after the summary.
    expect(getNextWalk(state, NEXT, NIGHT)).toBe(state);
    expect(getNextWalk(state, JUMP, NIGHT)).toBe(state);
  });

  it('asks right away when everything was logged at once', () => {
    expect(walk(ONE_BEER, [NEXT])).toMatchObject({step: 1, group: 0});
    expect(walk(ONE_BEER, [NEXT]).playing).toBeUndefined();
  });

  it('goes back one step at a time', () => {
    const summary = startWalk(NIGHT, 3);
    expect(walk(NIGHT, [BACK], summary)).toMatchObject({step: 2, group: 4});
    expect(walk(NIGHT, [BACK, BACK], summary)).toMatchObject({
      step: 1,
      group: 2,
    });
    const first = walk(NIGHT, [BACK, BACK, BACK], summary);
    expect(first).toMatchObject({step: 0, group: 0});
    expect(getNextWalk(first, BACK, NIGHT)).toBe(first);
  });

  it('goes back to the first screen from a summary it jumped to', () => {
    const summary = walk(NIGHT, [JUMP]);
    expect(summary).toMatchObject({step: 3, group: 4, hasJumped: true});
    const first = getNextWalk(summary, BACK, NIGHT);
    expect(first).toMatchObject({step: 0, group: 0, hasJumped: false});
    // Nothing of the night was shown yet, so it still plays.
    expect(getNextWalk(first, NEXT, NIGHT).playing).toBeDefined();
  });

  it('goes on where it was left', () => {
    expect(startWalk(NIGHT, 2)).toMatchObject({step: 2, group: 4});
    expect(startWalk(NIGHT, 9)).toMatchObject({step: 3, group: 4});
    expect(startWalk(NIGHT, -1)).toMatchObject({step: 0, group: 0});
  });
});

describe('the replay', () => {
  it('plays the groups up to the question', () => {
    const leaving = walk(NIGHT, [NEXT]);
    // It's still the step being left, and that's the one that is stored.
    expect(leaving).toMatchObject({step: 0, group: 0});
    const {state, groups, time} = playOut(NIGHT, leaving);
    expect(groups).toEqual([0, 1, 2]);
    expect(show(state)).toMatchObject({step: 1, group: 2, isPlaying: false});
    expect(time).toBe(260 + REPLAY_BEAT_MS + 420);
  });

  it('goes on from the last question to the next', () => {
    const {state} = playOut(NIGHT, walk(NIGHT, [NEXT]));
    const second = playOut(NIGHT, getNextWalk(state, NEXT, NIGHT));
    expect(second.groups).toEqual([2, 3, 4]);
    expect(second.state).toMatchObject({step: 2, group: 4});
    // The summary comes at once.
    expect(show(getNextWalk(second.state, NEXT, NIGHT))).toMatchObject({
      step: 3,
      isPlaying: false,
    });
  });

  it('ends early on a tap, on the screen it was going to', () => {
    const state = walk(NIGHT, [NEXT, PLAY, SKIP]);
    expect(show(state)).toMatchObject({step: 1, group: 2, isPlaying: false});
  });

  it('stops on Back, and stays on the step it was leaving', () => {
    const playing = walk(NIGHT, [NEXT, PLAY]);
    expect(canStepBack(playing)).toBe(true);
    expect(show(getNextWalk(playing, BACK, NIGHT))).toMatchObject({
      step: 0,
      group: 0,
      isPlaying: false,
    });

    const {state} = playOut(NIGHT, walk(NIGHT, [NEXT]));
    const second = walk(NIGHT, [NEXT, PLAY, BACK], state);
    expect(show(second)).toMatchObject({step: 1, group: 2, isPlaying: false});
  });

  it('ignores the way forward while it plays', () => {
    const playing = walk(NIGHT, [NEXT]);
    expect(getNextWalk(playing, NEXT, NIGHT)).toBe(playing);
    expect(getNextWalk(playing, JUMP, NIGHT)).toBe(playing);
  });

  it('plays nothing twice', () => {
    const {state} = playOut(NIGHT, walk(NIGHT, [NEXT]));
    const again = walk(NIGHT, [BACK, NEXT], state);
    expect(show(again)).toMatchObject({step: 1, group: 2, isPlaying: false});
    // What comes after it hasn't been seen and does play.
    expect(getNextWalk(again, NEXT, NIGHT).playing).toMatchObject({
      fromGroup: 2,
      toGroup: 4,
    });
  });

  it('remembers across a jump what it has played', () => {
    const {state} = playOut(NIGHT, walk(NIGHT, [NEXT]));
    const again = walk(NIGHT, [BACK, JUMP, BACK, NEXT], state);
    expect(show(again)).toMatchObject({step: 1, group: 2, isPlaying: false});
    expect(getNextWalk(again, NEXT, NIGHT).playing).toBeDefined();
  });

  it('changes nothing with a tap or a timer that comes too late', () => {
    const state = startWalk(NIGHT, 1);
    expect(getNextWalk(state, PLAY, NIGHT)).toBe(state);
    expect(getNextWalk(state, SKIP, NIGHT)).toBe(state);
    expect(getReplayDelay(state, NIGHT)).toBeUndefined();
  });

  it.each<[string, RecapWalkNight]>([
    ['five drinks', NIGHT],
    ['the long night', getNight('longNight')],
    ['forty groups', {groupCount: 40, questionGroups: [10, 25, 39]}],
    ['forty groups and one question', {groupCount: 40, questionGroups: [39]}],
  ])('takes at most four seconds altogether for %s', (_, night) => {
    let state = startWalk(night);
    let time = 0;
    while (state.step <= night.questionGroups.length) {
      const played = playOut(night, getNextWalk(state, NEXT, night));
      state = played.state;
      time += played.time;
    }
    expect(state.group).toBe(night.groupCount - 1);
    expect(time).toBeLessThanOrEqual(REPLAY_TOTAL_MS + 1);
    expect(getReplayBeat(night)).toBeGreaterThan(0);
    expect(getReplayBeat(night)).toBeLessThanOrEqual(REPLAY_BEAT_MS);
  });
});

describe('a night that changes meanwhile', () => {
  it('keeps the step when it still exists', () => {
    const state = startWalk(NIGHT, 1);
    expect(fitWalk(state, NIGHT)).toBe(state);
    expect(
      fitWalk(state, {groupCount: 6, questionGroups: [3, 5]}),
    ).toMatchObject({step: 1, group: 3});
  });

  it('ends on the summary when the questions are gone', () => {
    expect(fitWalk(startWalk(NIGHT, 3), ONE_BEER)).toMatchObject({
      step: 2,
      group: 0,
    });
  });

  it('stops a replay on its way to a group that is gone', () => {
    const playing = walk(NIGHT, [NEXT, PLAY]);
    expect(show(fitWalk(playing, ONE_BEER))).toMatchObject({
      step: 0,
      group: 0,
      isPlaying: false,
    });
  });
});
