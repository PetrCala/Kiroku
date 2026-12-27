import {placeAdded, planRecap, recapEnd} from '@libs/MorningRecap';
import type {RecapNow, RecapPlan} from '@libs/MorningRecap';
import {formatTime} from '@libs/ZonedTime';
import type {RecapDrink, RecapQuestion} from '@src/types/onyx';
import {
  buildNight,
  readTime,
  SAMPLE_NIGHTS,
} from '../../utils/morningRecapNights';
import type {SampleNight} from '../../utils/morningRecapNights';

const MINUTE = 60 * 1000;

function planOf({night}: SampleNight): RecapPlan {
  const plan = planRecap(night, undefined);
  if (!plan) {
    throw new Error('Nothing is logged in this night');
  }
  return plan;
}

let nextId = 0;
/** `count` taps on a chip under this question. */
function tap(question: RecapQuestion | undefined, count: number): RecapDrink[] {
  if (!question) {
    throw new Error('The night has no such question');
  }
  return Array.from({length: count}, () => {
    nextId += 1;
    return {id: `added-${nextId}`, key: 'beer', question};
  });
}

/** The rough times and the end, as the recap would say them. */
function describeAdded(plan: RecapPlan, added: RecapDrink[], now: RecapNow) {
  const placed = placeAdded(plan, added, now);
  const end = recapEnd(plan, placed);
  const at = (ts: number) => formatTime(ts, plan.timezone);
  return {
    times: placed.map(({ts}) => at(ts)),
    end: `${end.isAbout ? 'about ' : ''}${at(end.ts)}`,
  };
}

describe('the five drinks of the spec', () => {
  const night = SAMPLE_NIGHTS.fiveDrinks;
  const plan = planOf(night);
  const [gap, after] = plan.questions;

  it.each<[string, RecapDrink[], string[], string]>([
    ['nothing', [], [], '23:50'],
    ['one in the gap', tap(gap, 1), ['22:00'], '23:50'],
    ['two in the gap', tap(gap, 2), ['21:40', '22:15'], '23:50'],
    ['one after', tap(after, 1), ['00:35'], 'about 00:35'],
    ['two after', tap(after, 2), ['00:35', '01:20'], 'about 01:20'],
    [
      'four after',
      tap(after, 4),
      ['00:35', '01:20', '02:05', '02:50'],
      'about 02:50',
    ],
    [
      'five after, sharing the three hours',
      tap(after, 5),
      ['00:25', '01:00', '01:40', '02:15', '02:50'],
      'about 02:50',
    ],
    [
      'some of both, tapped in any order',
      [...tap(after, 1), ...tap(gap, 1), ...tap(after, 1)],
      ['22:00', '00:35', '01:20'],
      'about 01:20',
    ],
  ])('%s', (_name, added, times, end) => {
    expect(describeAdded(plan, added, night.now)).toEqual({times, end});
  });

  it('moves the end back when a drink is taken back', () => {
    const [first, second] = tap(after, 2);
    expect(describeAdded(plan, [first, second], night.now).end).toBe(
      'about 01:20',
    );
    expect(describeAdded(plan, [first], night.now).end).toBe('about 00:35');
    expect(describeAdded(plan, [], night.now).end).toBe('23:50');
  });

  it('keeps what is known about each drink', () => {
    const drink: RecapDrink = {
      id: 'a',
      key: 'wine',
      volume_ml: 150,
      abv: 0.13,
      question: after,
    };
    const [placed] = placeAdded(plan, [drink], night.now);
    expect(placed).toEqual({...drink, ts: expect.any(Number) as number});
  });
});

describe('other nights', () => {
  it('one beer: every 30 minutes, then the three hours are shared', () => {
    const night = SAMPLE_NIGHTS.oneBeer;
    const plan = planOf(night);
    const [after] = plan.questions;
    expect(describeAdded(plan, tap(after, 3), night.now)).toEqual({
      times: ['20:40', '21:10', '21:40'],
      end: 'about 21:40',
    });
    // The limit, 23:12, is rounded downwards.
    expect(describeAdded(plan, tap(after, 7), night.now)).toEqual({
      times: ['20:40', '21:05', '21:30', '21:55', '22:20', '22:45', '23:10'],
      end: 'about 23:10',
    });
  });

  it('three every hour: 20 minutes apart', () => {
    const night = buildNight({
      drinks: ['20:00', '21:00', '22:00'].flatMap(time => [
        `${time} beer`,
        `${time} beer`,
        `${time} beer`,
      ]),
    });
    const plan = planOf(night);
    expect(
      describeAdded(plan, tap(plan.questions.at(-1), 3), night.now).times,
    ).toEqual(['22:20', '22:40', '23:00']);
  });
});

describe('limits', () => {
  const night = SAMPLE_NIGHTS.fiveDrinks;
  const plan = planOf(night);
  const [gap, after] = plan.questions;

  it('hold for as many drinks as a session can take', () => {
    // 99 units of half a unit each, so just under two hundred.
    const inGap = placeAdded(plan, tap(gap, 195), night.now);
    expect(
      inGap.every(({ts}) => ts > gap.from && gap.type === 'gap' && ts < gap.to),
    ).toBe(true);
    const afterLast = placeAdded(plan, tap(after, 195), night.now);
    expect(
      afterLast.every(
        ({ts}) => ts >= after.from && ts <= after.from + 180 * MINUTE,
      ),
    ).toBe(true);
    [...inGap, ...afterLast].forEach(({ts}) => {
      expect(ts % (5 * MINUTE)).toBe(0);
    });
    expect(recapEnd(plan, inGap).isAbout).toBe(false);
  });

  it('hold off the five minutes', () => {
    // 20:02 to 21:58, and after it.
    const odd = buildNight({drinks: ['20:02 beer', '21:58 beer']});
    const oddPlan = planOf(odd);
    const [oddGap, oddAfter] = oddPlan.questions;
    const times = placeAdded(oddPlan, tap(oddGap, 150), odd.now);
    expect(times.at(0)?.ts).toBeGreaterThan(oddGap.from);
    expect(times.at(-1)?.ts).toBeLessThan(oddAfter.from);
    expect(
      describeAdded(oddPlan, tap(oddAfter, 180), odd.now).times.at(0),
    ).toBe('22:00');
    expect(describeAdded(oddPlan, tap(oddAfter, 180), odd.now).end).toBe(
      'about 00:55',
    );
  });

  it('never pass now', () => {
    // Opened again 40 minutes after a drink was logged.
    const now = {...night.now, time: after.from + 40 * MINUTE};
    expect(describeAdded(plan, tap(after, 1), now).times).toEqual(['00:30']);
    expect(describeAdded(plan, tap(after, 3), now).times).toEqual([
      '00:05',
      '00:15',
      '00:30',
    ]);
  });

  it('put a drink at the last logged one when that was just now', () => {
    const odd = buildNight({drinks: ['20:00 beer', '20:02 beer']});
    const oddPlan = planOf(odd);
    const now = {...odd.now, time: oddPlan.lastDrinkTime + MINUTE};
    expect(describeAdded(oddPlan, tap(oddPlan.questions[0], 2), now)).toEqual({
      times: ['20:02', '20:02'],
      end: '20:02',
    });
  });

  it('keep the end at the start or later', () => {
    const early = buildNight({drinks: ['20:00 beer'], start: '20:30'});
    expect(describeAdded(planOf(early), [], early.now).end).toBe('20:30');
  });
});

it('an end at a start moved past the added drinks is not rough', () => {
  const plan = planOf(buildNight({drinks: ['20:00 beer'], start: '21:30'}));
  expect(
    describeAdded(
      plan,
      tap(plan.questions[0], 1),
      SAMPLE_NIGHTS.fiveDrinks.now,
    ),
  ).toEqual({times: ['20:30'], end: '21:30'});
});

describe('a drink logged since the question was asked', () => {
  const before = buildNight({drinks: ['20:00 beer', '23:50 beer']});
  const [askedGap, askedAfter] = planOf(before).questions;

  it('this morning: what was added after the last drink stays right after it', () => {
    const plan = planOf(
      buildNight({drinks: ['20:00 beer', '23:50 beer', '09:10 beer']}),
    );
    expect(plan.questions.map(({type}) => type)).toEqual([
      'gap',
      'gap',
      'after',
    ]);
    // Half an hour apart, not spread over the nine hours to 09:10.
    expect(describeAdded(plan, tap(askedAfter, 2), before.now)).toEqual({
      times: ['00:20', '00:50'],
      end: '09:10',
    });
  });

  it('a gap that ends sooner now holds the drinks added in it', () => {
    const plan = planOf(
      buildNight({drinks: ['20:00 beer', '22:00 beer', '23:50 beer']}),
    );
    expect(describeAdded(plan, tap(askedGap, 1), before.now)).toEqual({
      times: ['21:00'],
      end: '23:50',
    });
  });

  it('stays before it where the stretch is no longer asked about', () => {
    const plan = planOf(
      buildNight({drinks: ['20:00 beer', '23:50 beer', '00:40 beer']}),
    );
    expect(plan.questions.map(({type}) => type)).toEqual(['gap', 'after']);
    expect(describeAdded(plan, tap(askedAfter, 3), before.now)).toEqual({
      times: ['00:05', '00:25', '00:40'],
      end: '00:40',
    });
  });

  it('inside the gap: the drinks keep to the stretch they were added in', () => {
    const plan = planOf(
      buildNight({
        drinks: ['20:00 beer', '20:40 beer', '23:50 beer'],
      }),
    );
    // 20:00 to 23:50 is 230 minutes.
    expect(describeAdded(plan, tap(askedGap, 1), before.now)).toEqual({
      times: ['21:55'],
      end: '23:50',
    });
  });
});

describe('nights the clocks change', () => {
  it('forward: 45 minutes are 45 minutes', () => {
    const night = buildNight({
      day: '2026-03-28',
      drinks: ['23:30 beer', '00:15 beer', '01:30 beer'],
      now: '2026-03-29 09:00',
    });
    const plan = planOf(night);
    expect(
      describeAdded(plan, tap(plan.questions.at(-1), 2), night.now),
    ).toEqual({times: ['03:15', '04:00'], end: 'about 04:00'});
  });

  it('back: the second 02:15 is an hour after the first', () => {
    const night = buildNight({
      day: '2026-10-24',
      drinks: ['23:30 beer', '00:15 beer', '01:30 beer'],
      now: '2026-10-25 09:00',
    });
    const plan = planOf(night);
    const placed = placeAdded(plan, tap(plan.questions.at(-1), 4), night.now);
    expect(placed.map(({ts}) => formatTime(ts, plan.timezone))).toEqual([
      '02:15',
      '02:00',
      '02:45',
      '03:30',
    ]);
    expect(placed.at(-1)?.ts).toBe(
      readTime('01:30', '2026-10-24', 'Europe/Prague') + 180 * MINUTE,
    );
  });

  it('rounds on the clock where the offset is not a whole hour', () => {
    const night = buildNight({
      drinks: ['20:12 beer'],
      timezone: 'Asia/Kathmandu',
    });
    const plan = planOf(night);
    expect(
      describeAdded(plan, tap(plan.questions[0], 1), night.now).times,
    ).toEqual(['20:40']);
  });
});
