import {planRecap} from '@libs/MorningRecap';
import type {RecapPlan} from '@libs/MorningRecap';
import {formatTime} from '@libs/ZonedTime';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';
import type {NightOptions, SampleNight} from '../../utils/morningRecapNights';

const MINUTE = 60 * 1000;

function planOf({night}: SampleNight): RecapPlan {
  const plan = planRecap(night, undefined);
  if (!plan) {
    throw new Error('Nothing is logged in this night');
  }
  return plan;
}

/** The plan in the words of the spec's table. */
function describePlan(night: SampleNight) {
  const plan = planOf(night);
  const at = (ts: number) => formatTime(ts, plan.timezone);
  return {
    groups: plan.groups.map(
      ({from, to, drinkCount}) => `${at(from)} to ${at(to)}: ${drinkCount}`,
    ),
    questions: plan.questions.map(question =>
      question.type === 'gap'
        ? `${at(question.from)} to ${at(question.to)}`
        : `after ${at(question.from)}`,
    ),
    pace: plan.pace / MINUTE,
    line: `${at(plan.line.from)} to ${at(plan.line.to)}`,
    named: plan.line.hours.filter(({isNamed}) => isNamed).map(({ts}) => at(ts)),
  };
}

const repeat = (time: string, count: number) =>
  Array.from({length: count}, () => `${time} beer`);

describe('the nights of the spec', () => {
  it('five drinks', () => {
    expect(describePlan(SAMPLE_NIGHTS.fiveDrinks)).toEqual({
      groups: [
        '19:35 to 19:35: 1',
        '20:15 to 20:15: 1',
        '21:00 to 21:00: 1',
        '22:55 to 22:55: 1',
        '23:50 to 23:50: 1',
      ],
      questions: ['21:00 to 22:55', 'after 23:50'],
      pace: 45,
      line: '19:00 to 03:00',
      named: [
        '19:00',
        '20:00',
        '21:00',
        '22:00',
        '23:00',
        '00:00',
        '01:00',
        '02:00',
        '03:00',
      ],
    });
  });

  it('one beer', () => {
    expect(describePlan(SAMPLE_NIGHTS.oneBeer)).toEqual({
      groups: ['20:12 to 20:12: 1'],
      questions: ['after 20:12'],
      pace: 30,
      line: '20:00 to 00:00',
      named: ['20:00', '21:00', '22:00', '23:00', '00:00'],
    });
  });

  it('everything typed in at once', () => {
    expect(describePlan(SAMPLE_NIGHTS.typedInAtOnce)).toMatchObject({
      groups: ['21:04 to 21:05: 5'],
      questions: ['after 21:05'],
      pace: 30,
      line: '21:00 to 01:00',
    });
  });

  it.each<[string, string[], ReturnType<typeof describePlan>]>([
    [
      'three every hour',
      [...repeat('20:00', 3), ...repeat('21:00', 3), ...repeat('22:00', 3)],
      {
        groups: ['20:00 to 20:00: 3', '21:00 to 21:00: 3', '22:00 to 22:00: 3'],
        questions: ['after 22:00'],
        pace: 20,
        line: '20:00 to 01:00',
        named: ['20:00', '21:00', '22:00', '23:00', '00:00', '01:00'],
      },
    ],
    [
      'four, then one',
      [...repeat('20:00', 4), '21:20 beer'],
      {
        groups: ['20:00 to 20:00: 4', '21:20 to 21:20: 1'],
        questions: ['after 21:20'],
        pace: 45,
        line: '20:00 to 01:00',
        named: ['20:00', '21:00', '22:00', '23:00', '00:00', '01:00'],
      },
    ],
    [
      'one, then nine typed in',
      ['19:00 beer', ...repeat('20:25', 9)],
      {
        groups: ['19:00 to 19:00: 1', '20:25 to 20:25: 9'],
        questions: ['after 20:25'],
        pace: 30,
        line: '19:00 to 00:00',
        named: ['19:00', '20:00', '21:00', '22:00', '23:00', '00:00'],
      },
    ],
    [
      'pairs two hours apart',
      [...repeat('20:00', 2), ...repeat('22:00', 2)],
      {
        groups: ['20:00 to 20:00: 2', '22:00 to 22:00: 2'],
        questions: ['20:00 to 22:00', 'after 22:00'],
        pace: 30,
        line: '20:00 to 01:00',
        named: ['20:00', '21:00', '22:00', '23:00', '00:00', '01:00'],
      },
    ],
  ])('%s', (_name, drinks, expected) => {
    expect(describePlan(buildNight({drinks}))).toEqual(expected);
  });
});

describe('groups', () => {
  const groupsOf = (...drinks: string[]) =>
    describePlan(buildNight({drinks})).groups;

  it('count ten minutes from the first drink, not from the one before', () => {
    expect(
      groupsOf('20:00 beer', '20:06 beer', '20:10 beer', '20:12 beer'),
    ).toEqual(['20:00 to 20:10: 3', '20:12 to 20:12: 1']);
    expect(groupsOf('20:00 beer', '20:11 beer')).toHaveLength(2);
  });

  it('count drinks, not entries', () => {
    const night = buildNight({drinks: ['20:00 beer', '20:01 wine']});
    const [id, entry] = Object.entries(night.night.entries ?? {})[0];
    const plan = planRecap(
      {
        ...night.night,
        entries: {...night.night.entries, [id]: {...entry, count: 3}},
      },
      undefined,
    );
    expect(plan?.groups).toHaveLength(1);
    expect(plan?.groups[0].drinkCount).toBe(4);
    expect(plan?.drinkCount).toBe(4);
  });
});

describe('questions', () => {
  const questionsOf = (...drinks: string[]) =>
    describePlan(buildNight({drinks})).questions;

  it('start at 90 minutes, from the last drink of a group', () => {
    expect(questionsOf('20:00 beer', '21:29 beer')).toEqual(['after 21:29']);
    expect(questionsOf('20:00 beer', '21:30 beer')).toEqual([
      '20:00 to 21:30',
      'after 21:30',
    ]);
    expect(questionsOf('20:00 beer', '20:05 beer', '21:34 beer')).toEqual([
      'after 21:34',
    ]);
    expect(questionsOf('20:00 beer', '20:05 beer', '21:35 beer')).toEqual([
      '20:05 to 21:35',
      'after 21:35',
    ]);
  });

  it('are the two longest, in the order of the night', () => {
    // 100, 150 and 120 minutes.
    expect(
      questionsOf('18:00 beer', '19:40 beer', '22:10 beer', '00:10 beer'),
    ).toEqual(['19:40 to 22:10', '22:10 to 00:10', 'after 00:10']);
    // 100, 100 and 100: the first two.
    expect(
      questionsOf('18:00 beer', '19:40 beer', '21:20 beer', '23:00 beer'),
    ).toEqual(['18:00 to 19:40', '19:40 to 21:20', 'after 23:00']);
  });

  it('of the long sample night', () => {
    // 40, 150, 40, 105, 40, 35, 40, 30, 205, 80 and 125 minutes.
    expect(describePlan(SAMPLE_NIGHTS.longNight)).toMatchObject({
      questions: ['13:10 to 15:40', '20:30 to 23:55', 'after 03:20'],
      line: '12:00 to 07:00',
      named: [
        '12:00',
        '14:00',
        '16:00',
        '18:00',
        '20:00',
        '22:00',
        '00:00',
        '02:00',
        '04:00',
        '06:00',
      ],
      // (40 + 40 + 40 + 35 + 40 + 30 + 80) / 7
      pace: 305 / 7,
    });
  });
});

describe('pace', () => {
  const paceOf = (...drinks: string[]) =>
    planOf(buildNight({drinks})).pace / MINUTE;

  it('stays between 20 and 45 minutes', () => {
    expect(paceOf('20:00 beer', '20:15 beer', '20:30 beer')).toBe(20);
    expect(paceOf('20:00 beer', '20:35 beer', '21:10 beer')).toBe(35);
    expect(paceOf('20:00 beer', '21:00 beer', '22:00 beer')).toBe(45);
  });

  it('is 30 with fewer than three drinks', () => {
    expect(paceOf('20:00 beer', '20:25 beer')).toBe(30);
    expect(paceOf('20:00 beer', '20:00 beer', '20:25 beer')).toBe(25);
  });

  it('is 30 under ten minutes a drink, and 20 from ten on', () => {
    expect(paceOf('20:00 beer', ...repeat('20:30', 4))).toBe(30);
    expect(paceOf('20:00 beer', ...repeat('20:30', 3))).toBe(20);
  });

  it('leaves out the gaps that are asked about', () => {
    expect(paceOf('20:00 beer', '20:25 beer', '22:25 beer', '22:50 beer')).toBe(
      25,
    );
  });

  it('leaves out a third long gap that is not asked about', () => {
    expect(
      paceOf(
        '16:00 beer',
        '18:00 beer',
        '20:00 beer',
        '21:40 beer',
        '22:05 beer',
      ),
    ).toBe(25);
  });
});

describe('the line', () => {
  const lineOf = (options: NightOptions) => planOf(buildNight(options)).line;
  const HOUR = 60 * MINUTE;

  it('names every hour up to eight, and every second one past that', () => {
    const eight = lineOf({drinks: ['19:00 beer', '00:00 beer']});
    expect(eight.hours).toHaveLength(9);
    expect(eight.hours.every(({isNamed}) => isNamed)).toBe(true);
    const nine = lineOf({drinks: ['19:00 beer', '00:01 beer']});
    expect(nine.hours).toHaveLength(10);
    expect(nine.hours.map(({isNamed}) => isNamed)).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it('starts on a whole hour where the offset is not one', () => {
    const plan = planOf(
      buildNight({drinks: ['20:12 beer'], timezone: 'Asia/Kathmandu'}),
    );
    expect(formatTime(plan.line.from, 'Asia/Kathmandu')).toBe('20:00');
    expect(formatTime(plan.line.to, 'Asia/Kathmandu')).toBe('00:00');
  });

  it('has as many hours as passed when the clocks change', () => {
    // Prague, 29 March: 02:00 becomes 03:00. 25 October: 03:00 becomes 02:00.
    const forward = lineOf({
      day: '2026-03-28',
      drinks: ['22:10 beer', '23:50 beer'],
    });
    expect(
      forward.hours.map(({ts}) => formatTime(ts, 'Europe/Prague')),
    ).toEqual(['22:00', '23:00', '00:00', '01:00', '03:00', '04:00']);
    const back = lineOf({
      day: '2026-10-24',
      drinks: ['22:10 beer', '23:50 beer'],
    });
    expect(back.hours.map(({ts}) => formatTime(ts, 'Europe/Prague'))).toEqual([
      '22:00',
      '23:00',
      '00:00',
      '01:00',
      '02:00',
      '02:00',
    ]);
    expect(forward.to - forward.from).toBe(5 * HOUR);
    expect(back.to - back.from).toBe(5 * HOUR);
  });

  it('starts at the second 02:00 for a drink in the second hour', () => {
    // 25 October 2026, 02:30 comes twice: 00:30Z and 01:30Z.
    const second = Date.parse('2026-10-25T01:30:00Z');
    const night = buildNight({day: '2026-10-24', drinks: ['23:00 beer']});
    const [id, entry] = Object.entries(night.night.entries ?? {})[0];
    const plan = planRecap(
      {...night.night, entries: {[id]: {...entry, ts: second}}},
      undefined,
    );
    expect(plan?.line.from).toBe(Date.parse('2026-10-25T01:00:00Z'));
  });
});

describe("the recap's own drinks", () => {
  const {night} = SAMPLE_NIGHTS.fiveDrinks;
  const [first, , , , last] = Object.keys(night.entries ?? {});

  it('are not logged ones once a save got them into the session', () => {
    const plan = planRecap(night, {
      added: [{id: last, key: 'beer', question: {type: 'after', from: 0}}],
      takenBack: [first],
    });
    expect(plan?.drinkCount).toBe(3);
    expect(
      plan?.groups.map(({from}) => formatTime(from, plan.timezone)),
    ).toEqual(['20:15', '21:00', '22:55']);
  });

  it('leave nothing to plan when they are all there is', () => {
    expect(
      planRecap(night, {
        added: [],
        takenBack: Object.keys(night.entries ?? {}),
      }),
    ).toBeUndefined();
  });
});
