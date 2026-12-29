/**
 * Timed nights (docs/session-replay.md, 8): which sessions are one, when
 * their blocks land, what the timeline knows of the night, and the clock that
 * runs while one plays. What a plain night does is in SessionReplay.test.ts,
 * and it must not change: the last block here says so.
 */
import {getRecapGroups} from '@libs/MorningRecap/plan';
import {getSessionEntries} from '@libs/SessionEntries';
import {
  getSessionReplayClock,
  getSessionReplayClockStep,
  getSessionReplayFrame,
  getSessionReplayTimeline,
} from '@libs/SessionReplay';
import type {SessionReplayTimeline} from '@libs/SessionReplay';
import formatNightTime from '@libs/SessionReplay/clockText';
import {
  getNightLands,
  getNightReplayTimeline,
  getPlayMoment,
  getSessionNight,
} from '@libs/SessionReplay/night';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {beers, OWNER} from '../../utils/sessionNights';
import {
  at,
  nightOf,
  numbersOf,
  PUB_QUIZ,
  timedNightOf,
  timedSession,
} from '../../utils/timedNights';
import type {TimedDrink} from '../../utils/timedNights';

const {GROW, MIN_GAP, PLAY_MAX, CLOCK_STEP} = CONST.SESSION_REPLAY;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

function timelineOf(session: DrinkingSession): SessionReplayTimeline {
  const timeline = getNightReplayTimeline(
    numbersOf(session),
    timedNightOf(session),
  );
  if (!timeline) {
    throw new Error('This night should have a play.');
  }
  return timeline;
}

/**
 * The prototype's own `spread` (prototype/replay.js), word for word: the
 * reference the app's landing times are held to.
 */
function prototypeSpread(times: number[], span: number): number[] | null {
  const raw = times.slice(1).map((t, i) => t - times[i]);
  if (raw.length * MIN_GAP >= span) {
    return null;
  }
  const held = new Set<number>();
  let gaps: number[] = [];
  for (;;) {
    const rest = span - held.size * MIN_GAP;
    const restRaw = raw.reduce((sum, r, i) => (held.has(i) ? sum : sum + r), 0);
    gaps = raw.map((r, i) => {
      if (held.has(i)) {
        return MIN_GAP;
      }
      return restRaw > 0 ? (r / restRaw) * rest : 0;
    });
    const short = gaps.findIndex((g, i) => !held.has(i) && g < MIN_GAP);
    if (short < 0) {
      break;
    }
    held.add(short);
  }
  const lands = [0];
  for (const g of gaps) {
    lands.push((lands.at(-1) ?? 0) + g);
  }
  return lands;
}

describe('getSessionNight: what makes a night timed', () => {
  it('takes a live session with two groups 30 minutes apart', () => {
    const night = nightOf(
      timedSession([
        ['beer', '20:00'],
        ['beer', '20:30'],
      ]),
    );

    expect(night).toBeDefined();
    expect(night?.groups.map(({ts}) => ts)).toEqual([at('20:00'), at('20:30')]);
  });

  it('leaves a session entered afterwards, or of no known kind, plain', () => {
    const drinks: TimedDrink[] = [
      ['beer', '20:00'],
      ['beer', '21:00'],
    ];
    expect(nightOf(timedSession(drinks))).toBeDefined();
    expect(
      nightOf(timedSession(drinks, {type: CONST.SESSION.TYPES.EDIT})),
    ).toBeUndefined();
    expect(nightOf(timedSession(drinks, {type: undefined}))).toBeUndefined();
  });

  it('has two groups at least on every timed night, since a group spans 10 minutes at most', () => {
    // The rule doesn't count groups: 30 minutes from the first drink to the
    // last are never one group. The closest a timed night gets is two.
    const closest = nightOf(
      timedSession([
        ['beer', '20:00'],
        ['beer', '20:05'],
        ['beer', '20:10'],
        ['beer', '20:30'],
      ]),
    );
    expect(closest?.groups.map(({ts}) => ts)).toEqual([
      at('20:00'),
      at('20:30'),
    ]);
    // Drinks every 8 minutes over 40: no gap of 10, yet three groups,
    // since a group counts from its first drink and can't chain.
    const chained = nightOf(
      timedSession([
        ['beer', '20:00'],
        ['beer', '20:08'],
        ['beer', '20:16'],
        ['beer', '20:24'],
        ['beer', '20:32'],
        ['beer', '20:40'],
      ]),
    );
    expect(chained?.groups.map(({drinkCount}) => drinkCount)).toEqual([
      2, 2, 2,
    ]);
  });

  it('needs at least 30 minutes from the first drink to the last', () => {
    const session = (last: number) =>
      timedSession([['beer', '20:00']], {
        entries: {
          ...timedSession([['beer', '20:00']]).entries,
          late: {
            ts: last,
            key: 'beer',
            count: 1,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: OWNER,
            target_uid: OWNER,
            created_at: last,
          },
        },
      });

    expect(nightOf(session(at('20:30') - 1))).toBeUndefined();
    expect(nightOf(session(at('20:30')))).toBeDefined();
  });

  it('takes at most 16 hours from the first drink to the last, as the recap does', () => {
    const session = (last: number) =>
      timedSession([['beer', '20:00']], {
        end_time: last + HOUR,
        entries: {
          ...timedSession([['beer', '20:00']]).entries,
          late: {
            ts: last,
            key: 'beer',
            count: 1,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: OWNER,
            target_uid: OWNER,
            created_at: last,
          },
        },
      });

    const limit = at('20:00') + 16 * HOUR;
    expect(nightOf(session(limit))).toBeDefined();
    expect(nightOf(session(limit + 1))).toBeUndefined();
  });

  it('has the same groups as the recap has', () => {
    const session = timedSession([
      ['beer', '20:00'],
      ['wine', '20:04'],
      ['beer', '20:10'],
      ['strong_shot', '20:11'],
      ['beer', '21:30', 2],
      ['small_beer', '23:00', 0.5],
    ]);
    const recap = getRecapGroups(getSessionEntries(session, OWNER));
    const night = timedNightOf(session);

    expect(night.groups).toEqual(
      recap.map(group => ({
        ts: group.from,
        drinkCount: group.drinkCount,
        drinkKey: group.entries[0].key,
      })),
    );
    expect(night.groups.map(({drinkCount}) => drinkCount)).toEqual([
      3, 1, 2, 0.5,
    ]);
  });

  it('reads odd times without falling over, and plain when they tell nothing', () => {
    // Entries out of order: the night goes by their times.
    const shuffled = timedSession([
      ['beer', '22:00'],
      ['wine', '20:00'],
      ['beer', '21:00'],
    ]);
    expect(timedNightOf(shuffled)).toMatchObject({
      first: at('20:00'),
      last: at('22:00'),
    });
    expect(timedNightOf(shuffled).groups[0].drinkKey).toBe('wine');

    // Everything typed in at one moment of a live session.
    expect(
      nightOf(
        timedSession([
          ['beer', '20:00'],
          ['beer', '20:00'],
          ['wine', '20:00'],
        ]),
      ),
    ).toBeUndefined();

    // No start, as a partial echo leaves it.
    const noStart = timedSession([
      ['beer', '20:00'],
      ['beer', '21:00'],
    ]);
    // @ts-expect-error -- a session as a partial merge leaves it, without its start
    delete noStart.start_time;
    expect(nightOf(noStart)).toBeUndefined();

    // No drinks at all.
    expect(nightOf(timedSession([]))).toBeUndefined();
  });

  it('ends the line at the session end, or at a drink after it', () => {
    const drinks: TimedDrink[] = [
      ['beer', '20:00'],
      ['beer', '22:00'],
    ];
    expect(
      timedNightOf(timedSession(drinks, {end_time: at('23:10')})).end,
    ).toBe(at('23:10'));
    // A drink after the end moves it to the drink.
    expect(
      timedNightOf(timedSession(drinks, {end_time: at('21:00')})).end,
    ).toBe(at('22:00'));
  });

  it('ends a running night now, and a forgotten one at its last drink', () => {
    const drinks: TimedDrink[] = [
      ['beer', '20:00'],
      ['beer', '21:00'],
    ];
    const running = timedSession(drinks, {
      ongoing: true,
      end_time: undefined,
    });
    expect(nightOf(running, at('21:20'))?.end).toBe(at('21:20'));
    // Never closed, and long past the time a live session counts.
    expect(nightOf(running, at('21:00') + 3 * 24 * HOUR)?.end).toBe(
      at('21:00'),
    );
  });

  describe('with photos on the top of the page', () => {
    const DRINKS: TimedDrink[] = [
      ['beer', '20:00'],
      ['beer', '21:00'],
    ];
    const NOW_THEN = at('21:20');
    const endWith = (
      overrides: Partial<DrinkingSession>,
      photoTimes: number[],
      now = NOW_THEN,
    ) => {
      const session = timedSession(DRINKS, overrides);
      return getSessionNight(session, numbersOf(session, now), {
        ownerID: OWNER,
        now,
        photoTimes,
      })?.end;
    };
    const RUNNING = {ongoing: true, end_time: undefined};

    it('reaches the latest one while it runs, when that is after now', () => {
      expect(endWith(RUNNING, [at('20:30'), at('21:45'), at('21:30')])).toBe(
        at('21:45'),
      );
      expect(endWith(RUNNING, [at('20:30')])).toBe(NOW_THEN);
      expect(endWith(RUNNING, [NaN])).toBe(NOW_THEN);
    });

    it('goes no further than the longest night', () => {
      expect(endWith(RUNNING, [at('20:00') + 20 * HOUR])).toBe(
        at('20:00') + CONST.SESSION_REPLAY.TIMED_MAX_SPAN,
      );
    });

    it('keeps its own end once it has ended, or was forgotten', () => {
      expect(endWith({end_time: at('21:05')}, [at('21:45')])).toBe(at('21:05'));
      expect(endWith(RUNNING, [at('21:45')], at('21:00') + 3 * 24 * HOUR)).toBe(
        at('21:00'),
      );
    });
  });

  it('colours the levels as the strip colours its blocks, from their times on', () => {
    // 1 unit each: yellow up to 5, then orange.
    const session = timedSession([
      ['beer', '20:00'],
      ['beer', '20:30', 4],
      ['beer', '21:30'],
      ['beer', '22:00'],
    ]);
    const numbers = numbersOf(session);
    const night = timedNightOf(session);
    const [yellow, orange] = [
      numbers.drinkBlocks[0].color,
      numbers.drinkBlocks.at(-1)?.color,
    ];

    expect(yellow).not.toBe(orange);
    expect(night.levels).toEqual([
      {from: at('20:00'), color: yellow},
      {from: at('21:30'), color: orange},
    ]);
  });
});

describe('getNightLands: the rhythm', () => {
  const lands = (times: number[], blocks = times.length) => {
    const duration = Math.min(PLAY_MAX, 400 + 80 * blocks);
    return {duration, lands: getNightLands(times, duration)};
  };

  it('lands the pub quiz as the prototype does', () => {
    const times = PUB_QUIZ.map(([, clock]) => at(clock));
    const {duration, lands: own} = lands(times);
    const reference = prototypeSpread(times, duration - GROW);
    expect(own).toHaveLength(times.length);
    expect(reference).toHaveLength(times.length);

    expect(reference).not.toBeNull();
    own?.forEach((land, index) => {
      expect(land).toBeCloseTo(reference?.[index] ?? NaN, 6);
    });
    // The two shots two minutes apart are held apart by the floor.
    expect((own?.[5] ?? 0) - (own?.[4] ?? 0)).toBeCloseTo(MIN_GAP, 6);
  });

  it('makes a long pause a pause, as the prototype does', () => {
    const times = ['20:00', '20:15', '20:30', '23:30', '23:45', '00:00'].map(
      at,
    );
    const {duration, lands: own} = lands(times);
    const reference = prototypeSpread(times, duration - GROW);
    expect(own).toHaveLength(times.length);
    expect(reference).toHaveLength(times.length);

    own?.forEach((land, index) => {
      expect(land).toBeCloseTo(reference?.[index] ?? NaN, 6);
    });
    // Three hours of six take most of the play.
    const pause = (own?.[3] ?? 0) - (own?.[2] ?? 0);
    expect(pause).toBeGreaterThan((duration - GROW) / 2);
  });

  it('makes a round of drinks at once a burst at the floor, as the prototype does', () => {
    // Six drinks logged at 22:00 at once, between two quiet ones.
    const times = [
      at('20:00'),
      ...Array.from({length: 6}, () => at('22:00')),
      at('23:30'),
    ];
    const {duration, lands: own} = lands(times);
    const reference = prototypeSpread(times, duration - GROW);
    expect(own).toHaveLength(times.length);
    expect(reference).toHaveLength(times.length);

    own?.forEach((land, index) => {
      expect(land).toBeCloseTo(reference?.[index] ?? NaN, 6);
    });
    for (let index = 2; index <= 6; index++) {
      expect((own?.[index] ?? 0) - (own?.[index - 1] ?? 0)).toBeCloseTo(
        MIN_GAP,
        6,
      );
    }
  });

  it('keeps drinks at one time a burst at the floor, short of the end', () => {
    const times = [at('20:00'), at('20:00'), at('20:00')];
    const {duration, lands: own} = lands(times);

    // The gaps don't fill the play, so the last isn't moved to its end.
    expect(duration - GROW).toBeGreaterThan(2 * MIN_GAP);
    expect(own).toEqual([0, MIN_GAP, 2 * MIN_GAP]);
    expect(own).toEqual(prototypeSpread(times, duration - GROW));
  });

  it('keeps every gap at the floor or more, the first at 0 and the last at the end', () => {
    const times = PUB_QUIZ.map(([, clock]) => at(clock));
    const {duration, lands: own} = lands(times);

    expect(own).toHaveLength(times.length);
    expect(own?.at(0)).toBe(0);
    expect(own?.at(-1)).toBe(duration - GROW);
    own?.slice(1).forEach((land, index) => {
      expect(land - (own[index] ?? 0)).toBeGreaterThanOrEqual(MIN_GAP - 1e-9);
    });
  });

  it('lands 28 blocks in rhythm and 29 evenly, as the prototype does', () => {
    // A drink every 10 minutes, with a round of three in the middle.
    const night = (count: number) =>
      Array.from({length: count}, (_, index) =>
        index >= 13 && index <= 15
          ? at('20:00') + 13 * 10 * MINUTE
          : at('20:00') + index * 10 * MINUTE,
      );

    const of28 = lands(night(28));
    const reference28 = prototypeSpread(night(28), of28.duration - GROW);
    expect(of28.lands).toHaveLength(28);
    of28.lands?.forEach((land, index) => {
      expect(land).toBeCloseTo(reference28?.[index] ?? NaN, 6);
    });

    const of29 = lands(night(29));
    expect(prototypeSpread(night(29), of29.duration - GROW)).toBeNull();
    expect(of29.lands).toBeUndefined();
  });
});

describe('getNightReplayTimeline: the night in the timeline', () => {
  it('lands the blocks at the rhythm and keeps what the plain play has', () => {
    const session = timedSession(PUB_QUIZ);
    const numbers = numbersOf(session);
    const plain = getSessionReplayTimeline(numbers);
    const timeline = timelineOf(session);
    const times = PUB_QUIZ.map(([, clock]) => at(clock));

    expect(timeline.duration).toBe(plain?.duration);
    expect(timeline.steps.map(({units, counts}) => ({units, counts}))).toEqual(
      plain?.steps.map(({units, counts}) => ({units, counts})),
    );
    expect(timeline.steps.map(({at: land}) => land)).toEqual(
      getNightLands(times, timeline.duration),
    );
  });

  it('knows the night: its timezone, its first and last drink, and when each group lands', () => {
    const timeline = timelineOf(timedSession(PUB_QUIZ));

    expect(timeline.night).toMatchObject({
      timezone: 'UTC',
      from: at('20:05'),
      to: at('01:05'),
    });
    // The two shots are one group, which lands with the first of them.
    expect(timeline.night?.groups.map(({ts}) => ts)).toEqual(
      ['20:05', '20:50', '21:35', '22:25', '23:40', '00:25', '01:05'].map(at),
    );
    expect(timeline.night?.groups.map(({at: land}) => land)).toEqual(
      [0, 1, 2, 3, 4, 6, 7].map(index => timeline.steps[index].at),
    );
  });

  it('says when each block lands for blocks that are not one drink', () => {
    const session = timedSession([
      // A drink and a half: two blocks at one time, a burst.
      ['beer', '20:00', 1.5],
      // Counts 0 units: no block, so no landing of its own. Its count comes
      // in with the next block, at that block's own time.
      ['other', '20:40'],
      ['wine', '21:10'],
      ['beer', '22:30'],
    ]);
    const numbers = numbersOf(session);
    const timeline = timelineOf(session);

    expect(numbers.blockTimes).toEqual(
      ['20:00', '20:00', '21:10', '22:30'].map(at),
    );
    const lands = timeline.steps.map(({at: land}) => land);
    expect(lands[1] - lands[0]).toBeCloseTo(MIN_GAP, 6);
    expect(lands).toEqual(
      getNightLands(numbers.blockTimes ?? [], timeline.duration),
    );
    // The 0-unit drink's group lands between its neighbours, in proportion.
    const other = timeline.night?.groups[1].at ?? NaN;
    expect(other).toBeCloseTo(
      lands[1] + ((40 * MINUTE) / (70 * MINUTE)) * (lands[2] - lands[1]),
      6,
    );
  });

  it('lands a merged block past 48 drinks at the time of its first drink', () => {
    // 50 beers of 1 unit, one every five minutes: yellow up to 5, orange up
    // to 10, red after, so three merged blocks.
    const drinks = Array.from({length: 50}, (_, index): TimedDrink => [
      'beer',
      new Date(at('18:00') + index * 5 * MINUTE).toISOString().slice(11, 16),
    ]);
    const session = timedSession(drinks);
    const numbers = numbersOf(session);
    const timeline = timelineOf(session);

    expect(numbers.drinkBlocks).toHaveLength(3);
    expect(numbers.blockTimes).toEqual([
      at('18:00'),
      at('18:00') + 5 * 5 * MINUTE,
      at('18:00') + 10 * 5 * MINUTE,
    ]);
    // The red level runs from the 11th beer to the 50th, and its block lands
    // at the 11th. The 50th is a moment of the rhythm all the same, the last,
    // so the play gets to the drinks after the block's in their own time and
    // the clock goes on to the last drink instead of jumping.
    const last = at('18:00') + 49 * 5 * MINUTE;
    const span = timeline.duration - GROW;
    const lands = getNightLands(
      [...(numbers.blockTimes ?? []), last],
      timeline.duration,
    );
    expect(lands?.at(-1)).toBe(span);
    expect(timeline.steps.map(({at: land}) => land)).toEqual(
      lands?.slice(0, 3),
    );
    const lastLand = timeline.steps.at(-1)?.at ?? NaN;
    expect(timeline.night?.toAt).toBe(span);
    const tail = (timeline.night?.groups ?? []).filter(
      ({ts}) => ts > at('18:00') + 10 * 5 * MINUTE,
    );
    expect(tail.length).toBeGreaterThan(5);
    tail.forEach(({at: moment}, index) => {
      expect(moment).toBeGreaterThan(lastLand);
      expect(moment).toBeLessThanOrEqual(span);
      expect(moment).toBeGreaterThan(tail[index - 1]?.at ?? lastLand);
    });
    const middle = (lastLand + span) / 2;
    expect(getSessionReplayClock(middle, timeline)).toBeCloseTo(
      (at('18:00') + 10 * 5 * MINUTE + last) / 2,
      0,
    );
  });

  it('starts the play at a first drink that has no block', () => {
    // The 'other' counts 0 units, so only the beers have blocks.
    const session = timedSession([
      ['other', '20:00'],
      ['beer', '22:00'],
      ['beer', '22:40'],
    ]);
    const numbers = numbersOf(session);
    const timeline = timelineOf(session);
    const lands = getNightLands(
      [at('20:00'), at('22:00'), at('22:40')],
      timeline.duration,
    );

    expect(numbers.blockTimes).toEqual([at('22:00'), at('22:40')]);
    // The first drink is the play's start and isn't a block of its own.
    expect(timeline.steps).toHaveLength(2);
    expect(timeline.steps.map(({at: land}) => land)).toEqual(lands?.slice(1));
    expect(timeline.steps[0].at).toBeGreaterThan(MIN_GAP);
    expect(timeline.night?.groups.map(({at: moment}) => moment)).toEqual(lands);
    // The clock opens at 20:00 and gets to 22:00 as the first beer lands.
    expect(getSessionReplayClock(0, timeline)).toBe(at('20:00'));
    expect(getSessionReplayClockStep(0, timeline)).toBe(at('20:00'));
    expect(getSessionReplayClock(timeline.steps[0].at, timeline)).toBe(
      at('22:00'),
    );
    expect(
      getSessionReplayClock(timeline.steps[0].at / 2, timeline),
    ).toBeCloseTo(at('21:00'), 0);
  });

  it('keeps a round at once a burst, with a drink after it', () => {
    // Three beers at 20:00, and an 'other' of 0 units an hour later.
    const session = timedSession([
      ['beer', '20:00'],
      ['beer', '20:00'],
      ['beer', '20:00'],
      ['other', '21:00'],
    ]);
    const numbers = numbersOf(session);
    const timeline = timelineOf(session);
    const span = timeline.duration - GROW;

    expect(numbers.blockTimes).toEqual([at('20:00'), at('20:00'), at('20:00')]);
    expect(
      getNightLands(
        [at('20:00'), at('20:00'), at('20:00'), at('21:00')],
        timeline.duration,
      ),
    ).toEqual(
      prototypeSpread(
        [at('20:00'), at('20:00'), at('20:00'), at('21:00')],
        span,
      ),
    );
    expect(timeline.steps.map(({at: land}) => land)).toEqual([
      0,
      MIN_GAP,
      2 * MIN_GAP,
    ]);
    expect(timeline.night?.toAt).toBe(span);
  });

  it('gets to a last drink after the last block before the play ends', () => {
    const session = timedSession([
      ['beer', '20:00'],
      ['beer', '21:00'],
      ['other', '23:00'],
    ]);
    const timeline = timelineOf(session);
    const span = timeline.duration - GROW;

    expect(timeline.night?.toAt).toBe(span);
    expect(timeline.night?.groups.at(-1)?.at).toBe(span);
    timeline.night?.groups.forEach(({at: moment}) => {
      expect(moment).toBeLessThanOrEqual(span);
    });
    expect(getSessionReplayClock(span, timeline)).toBe(at('23:00'));
  });

  it('starts at a first drink and ends at a last one that have no block', () => {
    // An 'other' of 0 units either side of three beers.
    const session = timedSession([
      ['other', '20:00'],
      ['beer', '21:00'],
      ['beer', '21:30'],
      ['beer', '22:00'],
      ['other', '23:30'],
    ]);
    const timeline = timelineOf(session);
    const span = timeline.duration - GROW;
    const anchors = ['20:00', '21:00', '21:30', '22:00', '23:30'].map(at);
    const lands = getNightLands(anchors, timeline.duration);

    expect(numbersOf(session).blockTimes).toEqual(anchors.slice(1, 4));
    expect(lands?.at(0)).toBe(0);
    expect(lands?.at(-1)).toBe(span);
    // The beers land where they stand in the night, the two ends aside.
    expect(timeline.steps.map(({at: land}) => land)).toEqual(
      lands?.slice(1, 4),
    );
    expect(timeline.steps[0].at).toBeGreaterThan(0);
    expect(timeline.steps[2].at).toBeLessThan(span);
    expect(timeline.night?.groups.map(({at: moment}) => moment)).toEqual(lands);
    expect(timeline.night?.toAt).toBe(span);
    expect(getSessionReplayClock(0, timeline)).toBe(at('20:00'));
    expect(getSessionReplayClock(span, timeline)).toBe(at('23:30'));
  });

  it('lands evenly with a first drink that has no block, where its gap leaves no room', () => {
    // 28 beers land in rhythm by themselves. An 'other' of 0 units before
    // them is a 29th moment, and 28 gaps of 45 ms fill the longest play, so
    // they land evenly, the first a gap after the start.
    const beerTimes = Array.from(
      {length: 28},
      (_, index) => at('20:30') + index * 5 * MINUTE,
    );
    const session = timedSession([
      ['other', '20:00'],
      ...beerTimes.map(
        ts => ['beer', new Date(ts).toISOString().slice(11, 16)] as TimedDrink,
      ),
    ]);
    const timeline = timelineOf(session);
    const span = timeline.duration - GROW;

    expect(numbersOf(session).blockTimes).toEqual(beerTimes);
    expect(getNightLands(beerTimes, timeline.duration)).toHaveLength(28);
    expect(
      getNightLands([at('20:00'), ...beerTimes], timeline.duration),
    ).toBeUndefined();
    timeline.steps.forEach(({at: land}, index) => {
      expect(land).toBeCloseTo(((index + 1) / 28) * span, 6);
    });
    expect(timeline.night?.groups[0].at).toBe(0);
    expect(getSessionReplayClock(0, timeline)).toBe(at('20:00'));
    expect(getSessionReplayClock(timeline.steps[0].at, timeline)).toBe(
      at('20:30'),
    );
  });

  it('gets to the last drink with the last block on a night without a tail', () => {
    const timeline = timelineOf(timedSession(PUB_QUIZ));
    expect(timeline.night?.toAt).toBe(timeline.steps.at(-1)?.at);
  });

  it('plays numbers without block times as a plain night', () => {
    const session = timedSession(PUB_QUIZ);
    const {blockTimes, ...numbers} = numbersOf(session);

    expect(blockTimes).toHaveLength(8);
    expect(getNightReplayTimeline(numbers, timedNightOf(session))).toEqual(
      getSessionReplayTimeline(numbers),
    );
  });

  it('has nothing to play for a night of one block', () => {
    const session = timedSession([
      ['beer', '20:00'],
      ['other', '21:00'],
    ]);
    expect(
      getNightReplayTimeline(numbersOf(session), timedNightOf(session)),
    ).toBeUndefined();
  });
});

describe('getPlayMoment', () => {
  const times = [10, 20, 20, 40];
  const lands = [0, 100, 145, 300];

  it.each([
    [5, 0],
    [10, 0],
    [15, 50],
    [20, 100],
    [30, 145 + (300 - 145) / 2],
    [40, 300],
    [50, 300],
  ])('gets to %i at %f', (ts, moment) => {
    expect(getPlayMoment(ts, times, lands)).toBeCloseTo(moment, 9);
  });
});

describe('the clock of a timed night', () => {
  const timeline = timelineOf(timedSession(PUB_QUIZ));
  const groupAt = (index: number) => timeline.night?.groups[index].at ?? NaN;
  const lastAt = timeline.steps.at(-1)?.at ?? NaN;

  it('is at each group when its first block starts to land', () => {
    expect(getSessionReplayClock(0, timeline)).toBe(at('20:05'));
    ['20:50', '21:35', '22:25', '23:40', '00:25', '01:05'].forEach(
      (clock, index) => {
        expect(getSessionReplayClock(groupAt(index + 1), timeline)).toBe(
          at(clock),
        );
      },
    );
  });

  it('runs evenly between two groups and stands at the last drink to the end', () => {
    const halfway = (groupAt(1) + groupAt(2)) / 2;
    expect(getSessionReplayClock(halfway, timeline)).toBeCloseTo(
      (at('20:50') + at('21:35')) / 2,
      3,
    );
    expect(getSessionReplayClock(lastAt, timeline)).toBe(at('01:05'));
    expect(getSessionReplayClock(timeline.duration - 1, timeline)).toBe(
      at('01:05'),
    );
  });

  it('is gone at rest, and on a plain night', () => {
    expect(getSessionReplayClock(timeline.duration, timeline)).toBeUndefined();
    expect(getSessionReplayClock(PLAY_MAX, timeline)).toBeUndefined();
    const plain = getSessionReplayTimeline(beers(3));
    expect(plain && getSessionReplayClock(100, plain)).toBeUndefined();
  });

  it('is shown in steps of five minutes', () => {
    const halfway = (groupAt(1) + groupAt(2)) / 2;
    // Halfway from 20:50 to 21:35 is 21:12:30.
    expect(getSessionReplayClockStep(halfway, timeline)).toBe(at('21:10'));
    expect(
      (getSessionReplayClockStep(halfway, timeline) ?? 1) % CLOCK_STEP,
    ).toBe(0);
    expect(getSessionReplayClockStep(0, timeline)).toBe(at('20:05'));
    expect(
      getSessionReplayClockStep(timeline.duration, timeline),
    ).toBeUndefined();
  });

  it('is not in the row: its frames are those of a plain night', () => {
    [0, groupAt(2), timeline.duration - 1, PLAY_MAX].forEach(time => {
      expect(Object.keys(getSessionReplayFrame(time, timeline)).sort()).toEqual(
        ['counts', 'landed', 'units'],
      );
    });
  });

  it('says the time at chosen moments and nothing at rest', () => {
    const text = (time: number) => {
      const clock = getSessionReplayClockStep(time, timeline);
      return clock === undefined ? undefined : formatNightTime(clock, 'UTC');
    };

    expect(text(0)).toBe('20:05');
    expect(text((groupAt(1) + groupAt(2)) / 2)).toBe('21:10');
    expect(text(groupAt(4))).toBe('23:40');
    expect(text(groupAt(5))).toBe('00:25');
    expect(text(timeline.duration - 1)).toBe('01:05');
    expect(text(timeline.duration)).toBeUndefined();
    expect(text(PLAY_MAX)).toBeUndefined();
  });

  it('tells the time in the session timezone', () => {
    const prague = timelineOf(
      timedSession(PUB_QUIZ, {timezone: 'Europe/Prague' as SelectedTimezone}),
    );
    const clock = getSessionReplayClockStep(0, prague);
    expect(prague.night?.timezone).toBe('Europe/Prague');
    expect(clock && formatNightTime(clock, 'Europe/Prague')).toBe('21:05');
  });

  it('runs through the night the clocks go back, an hour at a time', () => {
    // Europe/Prague, 25 October 2026: 03:00 summer time is 02:00 winter time,
    // so from 00:30 to 03:30 UTC the clock reads 02:30, 02:30, 03:30, 04:30.
    const day = Date.UTC(2026, 9, 25);
    const utc = (hours: number) => day + hours * HOUR;
    const session = timedSession(
      [
        ['beer', '20:00'],
        ['beer', '21:00'],
      ],
      {timezone: 'Europe/Prague' as SelectedTimezone},
    );
    const entries = Object.values(session.entries ?? {});
    const shifted = {
      ...session,
      start_time: utc(0),
      end_time: utc(4),
      entries: Object.fromEntries(
        [0.5, 1.5, 2.5, 3.5].map((hours, index) => [
          `e${index}`,
          {...entries[0], ts: utc(hours), created_at: utc(hours)},
        ]),
      ),
    };
    const fallBack = timelineOf(shifted);
    const told = (fallBack.night?.groups ?? []).map(({ts}) =>
      formatNightTime(ts, 'Europe/Prague'),
    );

    expect(told).toEqual(['02:30', '02:30', '03:30', '04:30']);
    // An hour of the night is an hour of the play, whatever the clock reads.
    const moments = (fallBack.night?.groups ?? []).map(
      ({at: moment}) => moment,
    );
    const waits = moments
      .slice(1)
      .map((moment, index) => moment - moments[index]);
    waits.forEach(wait => expect(wait).toBeCloseTo(waits[0], 6));
  });
});

describe('formatNightTime', () => {
  it('tells 24 hours, as the app writes times', () => {
    expect(formatNightTime(at('21:35'), 'UTC')).toBe('21:35');
    expect(formatNightTime(at('00:05'), 'UTC')).toBe('00:05');
    expect(formatNightTime(at('21:00'), 'UTC')).toBe('21:00');
  });

  it('says nothing for a time that cannot be told', () => {
    expect(formatNightTime(NaN, 'UTC')).toBeUndefined();
  });
});

describe('a plain night stays as it was', () => {
  it('has no night in its timeline and no clock in its frames', () => {
    const timeline = getSessionReplayTimeline(beers(4));

    expect(timeline && 'night' in timeline).toBe(false);
    [0, 100, 400, PLAY_MAX].forEach(time => {
      const frame = timeline && getSessionReplayFrame(time, timeline);
      expect(frame && Object.keys(frame).sort()).toEqual([
        'counts',
        'landed',
        'units',
      ]);
    });
  });

  it('plays the same with block times as without them', () => {
    const {blockTimes, ...numbers} = beers(4);

    expect(blockTimes).toHaveLength(4);
    expect(getSessionReplayTimeline({...numbers, blockTimes})).toEqual(
      getSessionReplayTimeline(numbers),
    );
  });
});
