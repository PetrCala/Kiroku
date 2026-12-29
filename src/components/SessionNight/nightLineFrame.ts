import {getLineX} from '@components/MorningRecap/lineLayout';
import type {RecapLineAxis} from '@components/MorningRecap/lineLayout';
import {getSessionReplayClock} from '@libs/SessionReplay';
import type {SessionReplayTimeline} from '@libs/SessionReplay';
import CONST from '@src/CONST';

/**
 * A timed night's line during a play (docs/session-replay.md, 8.3), as a pure
 * function of the play's one clock, so it can be drawn on the UI thread and
 * tested. Both read the timeline's `night`: a line whose play has none, or
 * whose play is at rest, is the line at rest.
 */

// A plain number of this module's own: a worklet takes along whatever it names.
const {GROW} = CONST.SESSION_REPLAY;

/**
 * How far a mark or a tile has come in `time` ms into a play, from its
 * moment `at`. Whole when it has none, and from the end on. Ahead of what
 * calls it: a worklet takes along what it names when it's declared.
 */
function getGrowthFrom(
  time: number,
  timeline: SessionReplayTimeline,
  at: number | undefined,
): number {
  'worklet';

  if (at === undefined || time >= timeline.duration) {
    return 1;
  }
  const start = Math.min(at, timeline.duration - GROW);
  const progress = Math.max(0, Math.min(1, (time - start) / GROW));
  const left = 1 - progress;
  return 1 - left * left * left;
}

/**
 * How far a mark has come in, from 0 to 1, `time` ms into a play: over `GROW`
 * ms from the moment the play gets to its first group, easing out, the way a
 * block of the bar lands. So it comes in as the marker passes it. One the
 * play gets to later than `GROW` before its end starts then all the same, so
 * it has come in whole as the play ends. A mark the play doesn't know is
 * whole, as it is at rest.
 *
 * @param group - the first group the mark stands for: an index in the night's `groups`
 */
function getNightMarkGrowth(
  time: number,
  timeline: SessionReplayTimeline,
  group: number,
): number {
  'worklet';

  return getGrowthFrom(time, timeline, timeline.night?.groups[group]?.at);
}

/**
 * How far a photo's tile has come in, from 0 to 1, `time` ms into a play: as
 * a mark does, from the moment the play gets to the photo's time, so it comes
 * in as the marker passes it. A tile the play doesn't know is whole, as it is
 * at rest.
 *
 * @param photoId - the photo's id, as in the timeline's `photos`
 */
function getNightTileGrowth(
  time: number,
  timeline: SessionReplayTimeline,
  photoId: string,
): number {
  'worklet';

  const photo = timeline.photos?.find(({id}) => id === photoId);
  return getGrowthFrom(time, timeline, photo?.at);
}

/**
 * Where the marker stands on the line `time` ms into a play: at the night's
 * time on its clock. `undefined` at rest and for a play without the night,
 * where there is no marker.
 */
function getNightMarkerX(
  time: number,
  timeline: SessionReplayTimeline,
  axis: RecapLineAxis,
): number | undefined {
  'worklet';

  const clock = getSessionReplayClock(time, timeline);
  return clock === undefined ? undefined : getLineX(axis, clock);
}

export {getNightMarkerX, getNightMarkGrowth, getNightTileGrowth};
