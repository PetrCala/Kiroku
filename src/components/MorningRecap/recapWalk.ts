import type {RecapPlan} from '@libs/MorningRecap';

/** How long the replay waits before its first group, and after its last. */
const REPLAY_BEFORE_MS = 260;
const REPLAY_AFTER_MS = 420;

/** From one group to the next, when there's time for it. */
const REPLAY_BEAT_MS = 460;

/** All replay in one recap put together. With many groups the beat shrinks. */
const REPLAY_TOTAL_MS = 4000;

/** What the walk has to know about the night. */
type RecapWalkNight = {
  groupCount: number;

  /** For each question, the last group before its stretch */
  questionGroups: number[];
};

type RecapWalkState = {
  /**
   * 0 is the first screen, then one step per question, then the summary
   * (`getSummaryStep`). While the night plays it's still the step being left.
   */
  step: number;

  /** The group of drinks the night has got to */
  group: number;

  /** The furthest one it has ever got to. Nothing up to it plays again. */
  playedGroup: number;

  /** The user went to the summary past the questions, so Back skips them too */
  hasJumped: boolean;

  /** The night is playing on its way to this step */
  playing?: {fromGroup: number; toGroup: number; toStep: number};
};

type RecapWalkAction =
  /** The way forward. Without `canPlay` the drinks in between don't play. */
  | {type: 'next'; canPlay: boolean}
  /** Straight to the summary */
  | {type: 'jump'}
  /** The next moment of the replay, after `getReplayDelay` */
  | {type: 'play'}
  /** The user has seen enough of the replay */
  | {type: 'skip'}
  | {type: 'back'};

function getWalkNight(plan: RecapPlan): RecapWalkNight {
  const lastGroup = plan.groups.length - 1;
  return {
    groupCount: plan.groups.length,
    questionGroups: plan.questions.map(({from}) => {
      const index = plan.groups.findIndex(({to}) => to === from);
      return index < 0 ? lastGroup : index;
    }),
  };
}

function getLastStep(night: RecapWalkNight): number {
  return night.questionGroups.length + 1;
}

/** Where the night has got to on a step. */
function getGroupOfStep(night: RecapWalkNight, step: number): number {
  if (step <= 0) {
    return 0;
  }
  return night.questionGroups[step - 1] ?? night.groupCount - 1;
}

function arrive(
  state: RecapWalkState,
  night: RecapWalkNight,
  step: number,
): RecapWalkState {
  const group = getGroupOfStep(night, step);
  return {
    step,
    group,
    playedGroup: Math.max(state.playedGroup, group),
    hasJumped: false,
  };
}

/** The recap opens on its first screen, or where it was left. */
function startWalk(night: RecapWalkNight, step = 0): RecapWalkState {
  const nearest = Math.max(0, Math.min(step, getLastStep(night)));
  const group = getGroupOfStep(night, nearest);
  return {step: nearest, group, playedGroup: group, hasJumped: false};
}

/**
 * The same walk through a night that has changed meanwhile: a drink was logged
 * or removed on another device.
 */
function fitWalk(state: RecapWalkState, night: RecapWalkNight): RecapWalkState {
  const lastStep = getLastStep(night);
  const lastGroup = night.groupCount - 1;
  if (state.playing) {
    return state.playing.toStep > lastStep || state.playing.toGroup > lastGroup
      ? startWalk(night, state.step)
      : state;
  }
  const step = Math.min(state.step, lastStep);
  const group = getGroupOfStep(night, step);
  if (step === state.step && group === state.group) {
    return state;
  }
  return {
    ...state,
    step,
    group,
    playedGroup: Math.min(Math.max(state.playedGroup, group), lastGroup),
  };
}

/** Whether Back has somewhere to go. On the first screen Android's leaves. */
function canStepBack(state: RecapWalkState): boolean {
  return state.step > 0 || !!state.playing;
}

function goForward(
  state: RecapWalkState,
  night: RecapWalkNight,
  canPlay: boolean,
): RecapWalkState {
  const toStep = state.step + 1;
  const toGroup = getGroupOfStep(night, toStep);
  if (!canPlay || toGroup <= state.playedGroup) {
    return arrive(state, night, toStep);
  }
  const fromGroup = Math.max(state.group, state.playedGroup);
  return {
    ...state,
    group: fromGroup,
    playedGroup: fromGroup,
    playing: {fromGroup, toGroup, toStep},
  };
}

/** The walk after one action. An action that means nothing now changes nothing. */
function getNextWalk(
  current: RecapWalkState,
  action: RecapWalkAction,
  night: RecapWalkNight,
): RecapWalkState {
  const state = fitWalk(current, night);
  const {playing, step, group} = state;
  switch (action.type) {
    case 'next':
      return playing || step >= getLastStep(night)
        ? state
        : goForward(state, night, action.canPlay);
    case 'jump':
      return playing || step >= getLastStep(night)
        ? state
        : {
            ...arrive(state, night, getLastStep(night)),
            // What it jumps over isn't seen, and still plays after a way back.
            playedGroup: state.playedGroup,
            hasJumped: true,
          };
    case 'play':
      if (!playing) {
        return state;
      }
      return group >= playing.toGroup
        ? arrive(state, night, playing.toStep)
        : {...state, group: group + 1, playedGroup: group + 1};
    case 'skip':
      return playing ? arrive(state, night, playing.toStep) : state;
    case 'back':
      if (playing) {
        // It stops, and the user is back on the step they were leaving.
        return arrive(state, night, step);
      }
      if (step === 0) {
        return state;
      }
      return arrive(state, night, state.hasJumped ? 0 : step - 1);
    default:
      return state;
  }
}

/**
 * How long a group stays on screen while the night plays. A recap plays at
 * most from its first group to its last one, in as many parts as there are
 * questions with drinks before them, and all of that fits `REPLAY_TOTAL_MS`.
 */
function getReplayBeat(night: RecapWalkNight): number {
  const beatCount = night.groupCount - 1;
  if (beatCount <= 0) {
    return REPLAY_BEAT_MS;
  }
  const partCount = new Set(night.questionGroups.filter(group => group > 0))
    .size;
  const pauses = partCount * (REPLAY_BEFORE_MS + REPLAY_AFTER_MS);
  return Math.min(REPLAY_BEAT_MS, (REPLAY_TOTAL_MS - pauses) / beatCount);
}

/** When the next `play` is due (ms). `undefined` while nothing plays. */
function getReplayDelay(
  {playing, group}: RecapWalkState,
  night: RecapWalkNight,
): number | undefined {
  if (!playing) {
    return undefined;
  }
  if (group >= playing.toGroup) {
    return REPLAY_AFTER_MS;
  }
  return group === playing.fromGroup ? REPLAY_BEFORE_MS : getReplayBeat(night);
}

export {
  canStepBack,
  fitWalk,
  getNextWalk,
  getReplayBeat,
  getReplayDelay,
  getWalkNight,
  REPLAY_AFTER_MS,
  REPLAY_BEAT_MS,
  REPLAY_BEFORE_MS,
  REPLAY_TOTAL_MS,
  startWalk,
};
export type {RecapWalkAction, RecapWalkNight, RecapWalkState};
