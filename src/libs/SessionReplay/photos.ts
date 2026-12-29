import CONST from '@src/CONST';
import type {SessionReplayPhoto, SessionReplayTimeline} from '.';

/**
 * Photos during a play (docs/session-replay.md, 9): on a timed night a photo
 * added while the session ran steps in on the top of the page when the play
 * gets to its time, and on a play where none does, the first photo settles in.
 * All of it is a pure function of the play's one clock and its timeline, so it
 * can be drawn on the UI thread and tested.
 */

// Plain numbers of this module's own: a worklet takes along whatever it names,
// and naming `CONST` would take all of it to the UI thread.
const {PHOTO_FADE, ZOOM} = CONST.SESSION_REPLAY;

/**
 * Which stepping photos are in a play, by id: `true` for one that joined it,
 * `false` for one left out because it hadn't loaded when its moment came. A
 * photo whose moment hasn't come isn't in it.
 */
type ReplayPhotoJoins = Record<string, boolean>;

/** Whether any photo of the play steps in. A play where one does has no zoom. */
function hasReplayPhotoSteps(timeline: SessionReplayTimeline): boolean {
  'worklet';

  return !!timeline.photos?.some(({steps}) => steps);
}

/**
 * When a stepping photo starts to fade in, in ms into the play: at its
 * moment, or for one near the end early enough for its fade to end with the
 * play.
 */
function getReplayPhotoFadeStart(
  photo: SessionReplayPhoto,
  timeline: SessionReplayTimeline,
): number {
  'worklet';

  return Math.max(0, Math.min(photo.at, timeline.duration - PHOTO_FADE));
}

/**
 * Whether a stepping photo is in the play once the clock has moved from
 * `previous` to `time`, given what was said of it before (`joined`).
 *
 * Until its fade starts it isn't anywhere, so a play from empty forgets the
 * last one's. When its fade starts it joins if it has loaded, and is left out
 * if it hasn't, and that holds for the rest of the play and at rest: a photo
 * that loads later stays out of the play, which goes on without it.
 *
 * Only a play's own moments count: a block put at rest before its play began,
 * or one that comes up at rest, has no photo in it.
 *
 * @param previous - where the clock stood before, `null` the first time it's asked
 */
function getReplayPhotoJoin(
  time: number,
  previous: number | null,
  fadeStart: number,
  duration: number,
  isLoaded: boolean,
  joined: boolean | undefined,
): boolean | undefined {
  'worklet';

  if (time <= fadeStart) {
    return undefined;
  }
  if (joined !== undefined) {
    return joined;
  }
  const isPlaying =
    time < duration ||
    (previous !== null && previous > 0 && previous < duration);
  return isPlaying && isLoaded;
}

/**
 * Every stepping photo's place in the play once the clock has moved from
 * `previous` to `time` (`getReplayPhotoJoin`), or `joins` itself when none
 * has changed.
 *
 * @param loaded - the ids of the photos whose image has loaded
 */
function getReplayPhotoJoins(
  time: number,
  previous: number | null,
  timeline: SessionReplayTimeline,
  loaded: readonly string[],
  joins: ReplayPhotoJoins,
): ReplayPhotoJoins {
  'worklet';

  let next = joins;
  timeline.photos?.forEach(photo => {
    if (!photo.steps) {
      return;
    }
    const joined = getReplayPhotoJoin(
      time,
      previous,
      getReplayPhotoFadeStart(photo, timeline),
      timeline.duration,
      loaded.includes(photo.id),
      joins[photo.id],
    );
    if (joined === joins[photo.id]) {
      return;
    }
    if (next === joins) {
      next = {...joins};
    }
    if (joined === undefined) {
      delete next[photo.id];
    } else {
      next[photo.id] = joined;
    }
  });
  return next;
}

/**
 * How much of a stepping photo shows `time` ms into a play, from 0 to 1: it
 * fades in over `PHOTO_FADE` from its fade's start, if it joined the play,
 * and is whole from the end on. One that didn't join doesn't show.
 */
function getReplayPhotoOpacity(
  time: number,
  photo: SessionReplayPhoto,
  timeline: SessionReplayTimeline,
  joined: boolean | undefined,
): number {
  'worklet';

  if (!joined) {
    return 0;
  }
  if (time >= timeline.duration) {
    return 1;
  }
  const start = getReplayPhotoFadeStart(photo, timeline);
  return Math.max(0, Math.min(1, (time - start) / PHOTO_FADE));
}

/**
 * The stepping photo the top shows `time` ms into a play, which the count
 * and the dots follow: the last one in that is more than half in, or at rest
 * the last one in. `undefined` while none is, and the first photo is shown.
 */
function getReplayShownPhoto(
  time: number,
  timeline: SessionReplayTimeline,
  joins: ReplayPhotoJoins,
): string | undefined {
  'worklet';

  let shown: string | undefined;
  timeline.photos?.forEach(photo => {
    if (
      photo.steps &&
      joins[photo.id] &&
      (time >= timeline.duration ||
        time >= getReplayPhotoFadeStart(photo, timeline) + PHOTO_FADE / 2)
    ) {
      shown = photo.id;
    }
  });
  return shown;
}

/**
 * The stepping photo a play would rest on if it ended `time` ms into it, so
 * that the pager can be there before it does: the last one that is in, or
 * whose moment is still to come and that has loaded. At rest it's the last one
 * in. `undefined` for the first photo: none is, or the play hasn't begun, and
 * one that's put at rest before it begins has no photo in it.
 *
 * @param loaded - the ids of the photos whose image has loaded
 */
function getReplayRestPhoto(
  time: number,
  timeline: SessionReplayTimeline,
  loaded: readonly string[],
  joins: ReplayPhotoJoins,
): string | undefined {
  'worklet';

  if (time <= 0) {
    return undefined;
  }
  let rest: string | undefined;
  timeline.photos?.forEach(({id, steps}) => {
    if (steps && (joins[id] ?? loaded.includes(id))) {
      rest = id;
    }
  });
  return rest;
}

/**
 * How much larger the first photo is drawn `time` ms into a play: on a play
 * where no photo steps in it starts `ZOOM` larger and settles to its size
 * over the play, easing out. 1 when a photo steps in, and from the end on.
 */
function getReplayPhotoZoom(
  time: number,
  timeline: SessionReplayTimeline,
): number {
  'worklet';

  const {duration} = timeline;
  if (time >= duration || hasReplayPhotoSteps(timeline)) {
    return 1;
  }
  const left = 1 - Math.max(0, Math.min(1, time / duration));
  return 1 + ZOOM * left * left * left;
}

export {
  getReplayPhotoFadeStart,
  getReplayPhotoJoin,
  getReplayPhotoJoins,
  getReplayPhotoOpacity,
  getReplayPhotoZoom,
  getReplayRestPhoto,
  getReplayShownPhoto,
  hasReplayPhotoSteps,
};
export type {ReplayPhotoJoins};
