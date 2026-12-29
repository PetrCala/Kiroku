/**
 * Photos during a play (docs/session-replay.md, 9) as plain functions of the
 * play's clock: which photos are on the night and when each one's moment is,
 * which of them join a play, what the top shows and where it rests, and the
 * first photo settling in when none of them steps.
 */
import {getNightMarkerX} from '@components/SessionNight/nightLineFrame';
import {getLineX} from '@components/MorningRecap/lineLayout';
import {getSessionReplayTimeline} from '@libs/SessionReplay';
import type {SessionReplayTimeline} from '@libs/SessionReplay';
import {
  getNightPhotos,
  getNightReplayTimeline,
} from '@libs/SessionReplay/night';
import {
  getReplayPhotoFadeStart,
  getReplayPhotoJoins,
  getReplayPhotoOpacity,
  getReplayPhotoZoom,
  getReplayRestPhoto,
  getReplayShownPhoto,
  hasReplayPhotoSteps,
} from '@libs/SessionReplay/photos';
import type {ReplayPhotoJoins} from '@libs/SessionReplay/photos';
import CONST from '@src/CONST';
import {
  at,
  numbersOf,
  PUB_QUIZ,
  timedNightOf,
  timedSession,
} from '../../utils/timedNights';

const {GROW, PHOTO_FADE, PLAY_MAX, ZOOM} = CONST.SESSION_REPLAY;
const MINUTE = 60 * 1000;

// Drinks from 20:05 to 01:05, the session ended at 01:10.
const SESSION = timedSession(PUB_QUIZ);
const NUMBERS = numbersOf(SESSION);
const NIGHT = timedNightOf(SESSION);

const photo = (id: string, clock: string) => ({id, ts: at(clock)});

function timelineWith(
  ...photos: Array<{id: string; ts: number}>
): SessionReplayTimeline {
  const timeline = getNightReplayTimeline(NUMBERS, NIGHT, photos);
  if (!timeline) {
    throw new Error('This night should have a play.');
  }
  return timeline;
}

const FIRST = photo('first', '20:15');
const TIMELINE = timelineWith(
  FIRST,
  photo('second', '21:40'),
  photo('third', '23:45'),
);
const {duration} = TIMELINE;
const [, SECOND, THIRD] = TIMELINE.photos ?? [];
const BOTH = ['second', 'third'];

/** Moves the clock through these times and hands back who is in the play. */
function joinsAfter(
  times: number[],
  loadedAt: (time: number) => string[],
  timeline = TIMELINE,
  joins: ReplayPhotoJoins = {},
): ReplayPhotoJoins {
  let current = joins;
  let previous: number | null = null;
  times.forEach(time => {
    current = getReplayPhotoJoins(
      time,
      previous,
      timeline,
      loadedAt(time),
      current,
    );
    previous = time;
  });
  return current;
}

describe('getNightPhotos', () => {
  const ids = (...photos: Array<{id: string; ts: number}>) =>
    getNightPhotos(NIGHT, photos).map(({id}) => id);

  it('takes a photo from the first drink on, and not one a moment before it', () => {
    expect(
      ids(
        {id: 'before', ts: NIGHT.first - 1},
        {id: 'at', ts: NIGHT.first},
        {id: 'after', ts: NIGHT.first + 1},
      ),
    ).toEqual(['at', 'after']);
  });

  it("takes a photo up to the night's end, past the last drink, and not one after it", () => {
    expect(NIGHT.end).toBe(NIGHT.last + 5 * MINUTE);
    expect(
      ids(
        {id: 'after the last drink', ts: NIGHT.last + 1},
        {id: 'at the end', ts: NIGHT.end},
        {id: 'after the end', ts: NIGHT.end + 1},
      ),
    ).toEqual(['after the last drink', 'at the end']);
  });

  it('leaves out a photo whose time cannot be read', () => {
    expect(
      ids(
        {id: 'none', ts: undefined as unknown as number},
        {id: 'not a number', ts: Number.NaN},
      ),
    ).toEqual([]);
  });
});

describe("the photos' moments in a play", () => {
  it('has the first photo there from the start, and every later one on the night step in', () => {
    expect(TIMELINE.photos?.map(({id, steps}) => [id, steps])).toEqual([
      ['first', false],
      ['second', true],
      ['third', true],
    ]);
  });

  it('lets a later photo step in when the first is not on the night', () => {
    const {photos} = timelineWith(
      photo('before', '19:30'),
      photo('on it', '21:00'),
    );
    expect(photos?.map(({id, steps}) => [id, steps])).toEqual([
      ['on it', true],
    ]);
  });

  it("gets to each photo as the line's marker does, all through the night", () => {
    const axis = {from: at('20:00'), to: at('02:00'), start: 0, end: 360};
    // Every five minutes from the first drink to the last, with the ones in
    // and right after the round of 23:40 and 23:42 among them.
    const times: number[] = [];
    for (let ts = NIGHT.first; ts <= NIGHT.last; ts += 5 * MINUTE) {
      times.push(ts);
    }
    const timeline = timelineWith(...times.map(ts => ({id: `${ts}`, ts})));

    expect(timeline.photos).toHaveLength(times.length);
    timeline.photos?.forEach((moment, index) => {
      expect(getNightMarkerX(moment.at, timeline, axis)).toBeCloseTo(
        getLineX(axis, times[index]),
        3,
      );
    });
  });

  it("gives a photo after the last drink the last drink's moment", () => {
    const {photos, night} = timelineWith(FIRST, photo('late', '01:08'));
    expect(photos?.at(1)?.at).toBe(night?.toAt);
  });

  it('gives two photos of one minute one moment', () => {
    const {photos} = timelineWith(
      FIRST,
      photo('a', '22:00'),
      photo('b', '22:00'),
    );
    expect(photos?.at(1)?.at).toBe(photos?.at(2)?.at);
  });

  it('is the play it was without photos on the night', () => {
    const without = getNightReplayTimeline(NUMBERS, NIGHT);
    expect(timelineWith()).toStrictEqual(without);
    expect(
      timelineWith(photo('before', '19:00'), photo('after', '09:00')),
    ).toStrictEqual(without);
  });
});

describe('a photo fading in', () => {
  it('starts at its moment and takes PHOTO_FADE', () => {
    const start = getReplayPhotoFadeStart(SECOND, TIMELINE);
    const opacityAt = (time: number) =>
      getReplayPhotoOpacity(time, SECOND, TIMELINE, true);
    expect(start).toBe(SECOND.at);
    expect(opacityAt(start)).toBe(0);
    expect(opacityAt(start + PHOTO_FADE / 2)).toBeCloseTo(0.5);
    expect(opacityAt(start + PHOTO_FADE)).toBe(1);
  });

  it('starts early near the end, so that it is whole as the play ends', () => {
    const timeline = timelineWith(FIRST, photo('late', '01:05'));
    const late = timeline.photos?.at(1);
    if (!late) {
      throw new Error('The late photo should be on the night.');
    }
    expect(late.at).toBeCloseTo(timeline.duration - GROW);
    expect(getReplayPhotoFadeStart(late, timeline)).toBe(
      timeline.duration - PHOTO_FADE,
    );
    expect(
      getReplayPhotoOpacity(timeline.duration - 0.001, late, timeline, true),
    ).toBeCloseTo(1);
  });

  it('does not show at any time when it is not in the play', () => {
    [0, SECOND.at + PHOTO_FADE, duration, PLAY_MAX].forEach(time => {
      expect(getReplayPhotoOpacity(time, SECOND, TIMELINE, false)).toBe(0);
      expect(getReplayPhotoOpacity(time, SECOND, TIMELINE, undefined)).toBe(0);
    });
  });
});

describe('which photos join a play', () => {
  const PLAYED = [0, SECOND.at + 1, THIRD.at + 1, duration];

  it('takes each as its moment passes, and none before', () => {
    expect(joinsAfter([0, SECOND.at], () => BOTH)).toEqual({});
    expect(joinsAfter([0, SECOND.at + 1], () => BOTH)).toEqual({second: true});
    expect(joinsAfter(PLAYED, () => BOTH)).toEqual({second: true, third: true});
  });

  it('leaves out one that has not loaded at its moment, also when it loads later', () => {
    const joins = joinsAfter(PLAYED, time =>
      time > SECOND.at + 1 ? BOTH : ['third'],
    );
    expect(joins).toEqual({second: false, third: true});
  });

  it('takes every one that has loaded when a play is cut short', () => {
    const half = (SECOND.at + THIRD.at) / 2;
    expect(joinsAfter([0, half, PLAY_MAX], () => BOTH)).toEqual({
      second: true,
      third: true,
    });
    expect(joinsAfter([0, half, PLAY_MAX], () => ['second'])).toEqual({
      second: true,
      third: false,
    });
  });

  it('takes none when the block is put at rest before its play began, or comes up at rest', () => {
    const none = {second: false, third: false};
    expect(joinsAfter([0, PLAY_MAX], () => BOTH)).toEqual(none);
    expect(joinsAfter([PLAY_MAX], () => BOTH)).toEqual(none);
  });

  it('forgets the last play when the night plays again', () => {
    const last = joinsAfter(PLAYED, () => ['third']);
    expect(joinsAfter([0], () => BOTH, TIMELINE, last)).toEqual({});
    expect(joinsAfter(PLAYED, () => BOTH, TIMELINE, last)).toEqual({
      second: true,
      third: true,
    });
  });

  it('hands back the same answer while nothing changes', () => {
    const joins = joinsAfter(PLAYED, () => BOTH);
    expect(getReplayPhotoJoins(PLAY_MAX, duration, TIMELINE, [], joins)).toBe(
      joins,
    );
  });
});

describe('the photo the top shows, and the one it rests on', () => {
  const joins = {second: true, third: true};

  it('shows a photo from half its fade on', () => {
    const half = SECOND.at + PHOTO_FADE / 2;
    expect(getReplayShownPhoto(half - 1, TIMELINE, joins)).toBeUndefined();
    expect(getReplayShownPhoto(half, TIMELINE, joins)).toBe('second');
    expect(getReplayShownPhoto(duration, TIMELINE, joins)).toBe('third');
  });

  it('rests on the last photo that came in', () => {
    const left = {second: true, third: false};
    expect(getReplayShownPhoto(PLAY_MAX, TIMELINE, left)).toBe('second');
    expect(getReplayRestPhoto(PLAY_MAX, TIMELINE, BOTH, left)).toBe('second');
  });

  it('knows ahead where a play is going to rest, from what has loaded', () => {
    expect(getReplayRestPhoto(1, TIMELINE, [], {})).toBeUndefined();
    expect(getReplayRestPhoto(1, TIMELINE, ['second'], {})).toBe('second');
    expect(getReplayRestPhoto(1, TIMELINE, BOTH, {})).toBe('third');
  });

  it('is the first photo until the play begins', () => {
    expect(getReplayRestPhoto(0, TIMELINE, BOTH, {})).toBeUndefined();
    expect(getReplayShownPhoto(0, TIMELINE, {})).toBeUndefined();
  });
});

describe('the first photo settling in', () => {
  const plain = getSessionReplayTimeline(NUMBERS);

  it('starts ZOOM larger and comes to its size over the play, easing out', () => {
    if (!plain) {
      throw new Error('This night should have a play.');
    }
    expect(getReplayPhotoZoom(0, plain)).toBeCloseTo(1 + ZOOM);
    const half = getReplayPhotoZoom(plain.duration / 2, plain);
    expect(half).toBeGreaterThan(1);
    expect(half).toBeLessThan(1 + ZOOM / 2);
    expect(getReplayPhotoZoom(plain.duration, plain)).toBe(1);
    expect(getReplayPhotoZoom(PLAY_MAX, plain)).toBe(1);
  });

  it('does so on a timed night where no photo steps in', () => {
    [
      timelineWith(),
      timelineWith(FIRST),
      timelineWith(FIRST, photo('next day', '09:00')),
    ].forEach(timeline => {
      expect(hasReplayPhotoSteps(timeline)).toBe(false);
      expect(getReplayPhotoZoom(0, timeline)).toBeCloseTo(1 + ZOOM);
    });
  });

  it('does not when one does', () => {
    expect(hasReplayPhotoSteps(TIMELINE)).toBe(true);
    expect(getReplayPhotoZoom(0, TIMELINE)).toBe(1);
    expect(getReplayPhotoZoom(duration / 2, TIMELINE)).toBe(1);
  });
});
