/**
 * Where everything on the morning recap's line of the evening sits. What has to
 * hold on every phone and every night: marks never cover each other, the last
 * drink added after the night stands at its own time right before the end, a
 * mark stands for the same drinks from the first screen to the last, and every
 * drink is counted once.
 */
import {
  getLineLayout,
  getLineWidth,
  getLineX,
} from '@components/MorningRecap/lineLayout';
import type {RecapLineLayout} from '@components/MorningRecap/lineLayout';
import type {
  RecapHour,
  RecapLineAdded,
  RecapLineGroup,
  RecapLineModel,
  RecapStretch,
} from '@components/MorningRecap/types';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';

const {BEER, WINE, STRONG_SHOT, SMALL_BEER} = CONST.DRINKS.KEYS;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const PHONES = [390, 375, 320];
const ADDED_COUNTS = [1, 2, 4, 5, 6, 10, 30];

/** The evening of Friday 25 December. A time before noon is the next day's. */
function at(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return Date.UTC(2026, 11, hours < 12 ? 26 : 25, hours, minutes);
}

function getHours(from: number, to: number, timeZone = 'UTC'): RecapHour[] {
  const format = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });
  const count = Math.floor((to - from) / HOUR) + 1;
  return Array.from({length: Math.max(0, count)}, (_, index) => {
    const ts = from + index * HOUR;
    return {ts, label: format.format(ts)};
  });
}

type Night = {
  from: number;
  to: number;
  groups: RecapLineGroup[];

  /** The groups that a gap that's asked about comes after */
  gapsAfter?: number[];

  /** Between two drinks added after the last logged one, in minutes */
  pace?: number;
};

const SAMPLE: Night = {
  from: at('19:00'),
  to: at('03:00'),
  groups: [
    {ts: at('19:35'), keys: [BEER]},
    {ts: at('20:15'), keys: [BEER]},
    {ts: at('21:00'), keys: [WINE]},
    {ts: at('22:55'), keys: [WINE]},
    {ts: at('23:50'), keys: [STRONG_SHOT]},
  ],
  gapsAfter: [2],
  pace: 45,
};

const ONE_BEER: Night = {
  from: at('20:00'),
  to: at('00:00'),
  groups: [{ts: at('20:12'), keys: [BEER]}],
};

/** What's asked about, with some drinks added to each. Their times are given as the recap gives them. */
function getModel(
  night: Night,
  addedCounts: number[] = [],
  model: Partial<RecapLineModel> = {},
): RecapLineModel {
  const {from, to, groups, gapsAfter = [], pace = 30} = night;
  const lastGroup = groups.length - 1;
  const lastTs = groups.at(-1)?.ts ?? from;
  const stretches: RecapStretch[] = [
    ...gapsAfter.map(afterGroup => ({
      type: 'gap' as const,
      afterGroup,
      from: groups.at(afterGroup)?.ts ?? 0,
      to: groups.at(afterGroup + 1)?.ts ?? 0,
    })),
    {type: 'after', afterGroup: lastGroup, from: lastTs},
  ];
  const keys: DrinkKey[] = [BEER, WINE, SMALL_BEER, STRONG_SHOT];
  const added = stretches.flatMap((stretch, index): RecapLineAdded[] => {
    const count = addedCounts.at(index) ?? 0;
    const step = stretch.to
      ? (stretch.to - stretch.from) / (count + 1)
      : Math.min(pace * MINUTE, (3 * HOUR) / Math.max(1, count));
    return Array.from({length: count}, (_, drink) => ({
      id: `${index}-${drink}`,
      key: keys.at(drink % keys.length) ?? BEER,
      ts:
        Math.round((stretch.from + step * (drink + 1)) / (5 * MINUTE)) *
        5 *
        MINUTE,
      stretch: index,
    }));
  });
  return {
    from,
    to,
    hours: getHours(from, to),
    hoursUntilNow: getHours(to + HOUR, at('09:12')),
    groups,
    stretches,
    added,
    reachedGroup: lastGroup,
    reachedStretch: stretches.length,
    hasCurrentGroup: false,
    end: Math.max(lastTs, ...added.map(({ts}) => ts)),
    ...model,
  };
}

function layOut(model: RecapLineModel, phone: number): RecapLineLayout {
  return getLineLayout(model, getLineWidth(phone), phone);
}

type Edges = {left: number; right: number};

/** Both edges of every mark, from left to right. */
function getEdges({logged, added, metrics}: RecapLineLayout): Edges[] {
  return [
    ...logged.map(({x}) => ({x, width: metrics.markSize})),
    ...added.map(({x, width}) => ({x, width})),
  ]
    .sort((a, b) => a.x - b.x)
    .map(({x, width}) => ({left: x - width / 2, right: x + width / 2}));
}

function getCapLeft({span}: RecapLineLayout): number {
  return span.x + span.width - variables.recapCapWidth;
}

/** The least space between two marks next to each other, and before the cap. */
function getLeastSpace(layout: RecapLineLayout): number {
  const edges = getEdges(layout);
  const nextLefts = [
    ...edges.slice(1).map(({left}) => left),
    getCapLeft(layout),
  ];
  return Math.min(
    ...edges.map(({right}, index) => (nextLefts.at(index) ?? 0) - right),
  );
}

function countLogged({logged}: RecapLineLayout): number {
  return logged.reduce((sum, {count}) => sum + count, 0);
}

function getAddedIds({added}: RecapLineLayout): string[] {
  return added.flatMap(({ids}) => ids);
}

describe.each(PHONES)('the line on a phone %d wide', phone => {
  const nights = [
    ['the sample night', SAMPLE],
    ['one beer', ONE_BEER],
  ] as const;

  describe.each(nights)('%s', (_name, night) => {
    const gapCount = night.gapsAfter?.length ?? 0;
    const inGaps = (count: number) => Array<number>(gapCount).fill(count);

    it('gives every logged drink its own mark, at its own time', () => {
      const layout = layOut(getModel(night), phone);
      expect(layout.logged.map(({drinkKey}) => drinkKey)).toEqual(
        night.groups.map(({keys}) => keys.at(0)),
      );
      layout.logged.forEach(({x}, index) => {
        const ts = night.groups.at(index)?.ts ?? 0;
        expect(x).toBeCloseTo(getLineX(layout.axis, ts));
      });
      expect(getLeastSpace(layout)).toBeGreaterThan(0);
    });

    it.each(ADDED_COUNTS)('has room for %d added after the last', count => {
      const model = getModel(night, [...inGaps(0), count]);
      const layout = layOut(model, phone);
      expect(getLeastSpace(layout)).toBeGreaterThan(0);
      expect(getAddedIds(layout).sort()).toEqual(
        model.added.map(({id}) => id).sort(),
      );

      const last = model.added.at(-1);
      const lastMark = layout.added.at(-1);
      expect(lastMark?.ids).toEqual([last?.id]);
      expect(lastMark?.drinkKey).toBe(last?.key);
      expect(lastMark?.x).toBeCloseTo(getLineX(layout.axis, last?.ts ?? 0));
      expect(getCapLeft(layout)).toBeLessThan(layout.width);
    });

    it.each(ADDED_COUNTS)('has room for %d added everywhere', count => {
      const model = getModel(night, [...inGaps(count), count]);
      const layout = layOut(model, phone);
      expect(getLeastSpace(layout)).toBeGreaterThan(0);
      expect(getAddedIds(layout)).toHaveLength(model.added.length);
      expect(countLogged(layout)).toBe(night.groups.length);
    });
  });

  it('closes a crowd after the last drink up into a pill beside the last one', () => {
    const {added} = layOut(getModel(SAMPLE, [0, 5]), phone);
    expect(added.map(({key, label}) => ({key, label}))).toEqual([
      {key: 'pill-1', label: '+4'},
      {key: 'added-1-4', label: undefined},
    ]);
  });

  it('closes a crowded gap up into one pill with its number', () => {
    const layout = layOut(getModel(SAMPLE, [10]), phone);
    expect(layout.added).toHaveLength(1);
    expect(layout.added.at(0)).toMatchObject({key: 'pill-0', label: '10'});
  });

  it('merges a night of drinks ten minutes apart', () => {
    const groups = Array.from({length: 12}, (_, index) => ({
      ts: at('20:05') + index * 10 * MINUTE,
      keys: [BEER],
    }));
    const night = {from: at('20:00'), to: at('01:00'), groups};
    const layout = layOut(getModel(night, [4]), phone);
    expect(getLeastSpace(layout)).toBeGreaterThan(0);
    expect(layout.logged.length).toBeGreaterThan(2);
    expect(countLogged(layout)).toBe(12);

    // The first beer keeps its icon.
    expect(layout.logged.at(0)).toMatchObject({count: 1, drinkKey: BEER});

    // The night gets on, and no mark changes what it stands for or moves.
    const strip = (model: RecapLineModel) =>
      layOut(model, phone).logged.map(({key, x, count}) => ({key, x, count}));
    groups.forEach((_, reachedGroup) => {
      const model = getModel(night, [], {
        reachedGroup,
        reachedStretch: 0,
        hasCurrentGroup: true,
        end: undefined,
      });
      expect(strip(model)).toEqual(strip(getModel(night, [4])));
      const {logged} = layOut(model, phone);
      expect(logged.filter(({isCurrent}) => isCurrent)).toHaveLength(1);
      logged.forEach(({firstGroup, isDot}) => {
        expect(isDot).toBe(firstGroup > reachedGroup);
      });
    });
  });

  it('draws everything logged in one group as one number', () => {
    const night: Night = {
      ...ONE_BEER,
      groups: [{ts: at('20:12'), keys: [BEER, BEER, BEER, WINE]}],
    };
    const layout = layOut(getModel(night, [2]), phone);
    expect(layout.logged).toHaveLength(1);
    expect(layout.logged.at(0)).toMatchObject({
      count: 4,
      drinkKey: undefined,
      firstGroup: 0,
      lastGroup: 0,
    });
    expect(getLeastSpace(layout)).toBeGreaterThan(0);
  });

  it('keeps marks and labels apart on nights of any length', () => {
    // A drink every 90 minutes is the tightest gap that's asked about.
    for (let length = 2; length <= 11; length++) {
      const groups = Array.from({length}, (_, index) => ({
        ts: at('16:20') + index * 90 * MINUTE,
        keys: [WINE],
      }));
      const lastTs = groups.at(-1)?.ts ?? 0;
      const night: Night = {
        from: at('16:00'),
        to: Math.ceil((lastTs + 3 * HOUR) / HOUR) * HOUR,
        groups,
        gapsAfter: length > 2 ? [0, 1] : [0],
        pace: 20,
      };
      [0, 1, 2, 5, 30].forEach(count => {
        const counts = Array<number>(length > 2 ? 3 : 2).fill(count);
        const layout = layOut(getModel(night, counts), phone);
        expect(getLeastSpace(layout)).toBeGreaterThan(0);
        expect(getAddedIds(layout)).toHaveLength(count * counts.length);
        expect(countLogged(layout)).toBe(length);
        expect(getEdges(layout).at(0)?.left).toBeGreaterThanOrEqual(0);
        expect(getCapLeft(layout)).toBeLessThan(layout.width);

        const labels = [...layout.hours, ...layout.hoursUntilNow].filter(
          ({label}) => label !== undefined,
        );
        labels.slice(1).forEach(({x}, index) => {
          expect(x - (labels.at(index)?.x ?? 0)).toBeGreaterThan(18);
        });
      });
    }
  });
});

describe('merging marks that are too close', () => {
  it('starts with a merged mark when the first two drinks have no room of their own', () => {
    const night: Night = {
      ...SAMPLE,
      groups: [
        {ts: at('19:35'), keys: [BEER]},
        {ts: at('19:50'), keys: [BEER, WINE]},
        {ts: at('22:00'), keys: [WINE]},
      ],
      gapsAfter: [],
    };
    const {logged} = layOut(getModel(night), 390);
    expect(logged.map(({count, drinkKey}) => ({count, drinkKey}))).toEqual([
      {count: 3, drinkKey: undefined},
      {count: 1, drinkKey: WINE},
    ]);
  });

  it('never merges the two sides of a gap that is asked about', () => {
    // 19 hours on a narrow phone: 90 minutes are fewer points than a mark.
    const night: Night = {
      from: at('12:00'),
      to: at('12:00') + 19 * HOUR,
      groups: [
        {ts: at('12:05'), keys: [BEER]},
        {ts: at('13:35'), keys: [BEER]},
        {ts: at('03:50'), keys: [BEER]},
      ],
      gapsAfter: [0, 1],
    };
    const layout = layOut(getModel(night, [1, 1]), 390);
    expect(layout.logged).toHaveLength(3);
    expect(layout.added).toHaveLength(2);
    expect(getLeastSpace(layout)).toBeGreaterThan(0);
  });
});

describe('how far the night has got', () => {
  it('shows later drinks as dots and marks the current one', () => {
    const layout = layOut(
      getModel(SAMPLE, [1, 2], {
        reachedGroup: 2,
        reachedStretch: 1,
        hasCurrentGroup: true,
        askedStretch: 0,
        end: undefined,
      }),
      390,
    );
    expect(layout.logged.map(({isDot}) => isDot)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(layout.logged.map(({isCurrent}) => isCurrent)).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(layout.added.map(({isDot}) => isDot)).toEqual([false, true, true]);
    expect(layout.span.isVisible).toBe(false);
  });

  it('lights the stretch being asked about, from mark to mark or to the end', () => {
    const gap = layOut(getModel(SAMPLE, [], {askedStretch: 0}), 390);
    expect(gap.band?.x).toBeCloseTo(getLineX(gap.axis, at('21:00')));
    expect((gap.band?.x ?? 0) + (gap.band?.width ?? 0)).toBeCloseTo(
      getLineX(gap.axis, at('22:55')),
    );
    expect(gap.band?.isOpen).toBe(false);

    const after = layOut(getModel(SAMPLE, [], {askedStretch: 1}), 390);
    expect((after.band?.x ?? 0) + (after.band?.width ?? 0)).toBeCloseTo(
      after.width,
    );
    expect(after.band?.isOpen).toBe(true);
    expect(layOut(getModel(SAMPLE), 390).band).toBeUndefined();
  });

  it('puts the cap just past the last drink', () => {
    const {axis, span, metrics} = layOut(getModel(SAMPLE, [0, 1]), 390);
    expect(span.isVisible).toBe(true);
    expect(span.x).toBeCloseTo(getLineX(axis, at('19:35')));
    expect(span.x + span.width).toBeCloseTo(
      getLineX(axis, at('00:35')) + metrics.capOffset,
    );
  });
});

describe('hours', () => {
  it('labels every hour up to eight of them, and every second one past that', () => {
    const labels = (layout: RecapLineLayout) =>
      layout.hours.map(({label}) => label ?? '');
    expect(labels(layOut(getModel(SAMPLE), 320)).join(' ')).toBe(
      '19 20 21 22 23 00 01 02 03',
    );
    const longer = {...SAMPLE, to: at('05:00')};
    expect(labels(layOut(getModel(longer), 390))).toEqual([
      '19',
      '',
      '21',
      '',
      '23',
      '',
      '01',
      '',
      '03',
      '',
      '05',
    ]);
  });

  it('skips more labels when they would touch', () => {
    const hours = getHours(SAMPLE.from, SAMPLE.to).map(hour => ({
      ...hour,
      label: `${hour.label}:00`,
    }));
    const layout = layOut(getModel(SAMPLE, [], {hours}), 320);
    expect(layout.hours.map(({label}) => !!label)).toEqual([
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
    ]);
  });

  it('goes on past the end of the line up to now, in the same steps', () => {
    const layout = layOut(getModel(SAMPLE), 390);
    expect(layout.hoursUntilNow.map(({label}) => label)).toEqual([
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
    ]);
    const hourWidth = (layout.axis.end - layout.axis.start) / 8;
    expect(layout.hoursUntilNow.at(0)?.x).toBeCloseTo(
      layout.axis.end + hourWidth,
    );
  });

  it('stays in order and evenly spaced when the clocks go back', () => {
    // In Prague, 02:00 comes twice on 25 October 2026.
    const from = Date.UTC(2026, 9, 24, 18);
    const to = from + 8 * HOUR;
    const night: Night = {
      from,
      to,
      groups: [
        {ts: from + 10 * MINUTE, keys: [BEER]},
        {ts: from + 6.5 * HOUR, keys: [WINE]},
        {ts: from + 7.5 * HOUR, keys: [WINE]},
      ],
      gapsAfter: [0],
    };
    const layout = layOut(
      getModel(night, [2, 0], {
        hours: getHours(from, to, 'Europe/Prague'),
        hoursUntilNow: [],
      }),
      390,
    );
    expect(layout.hours.map(({label}) => label).join(' ')).toBe(
      '20 21 22 23 00 01 02 02 03',
    );
    const steps = layout.hours
      .slice(1)
      .map(({x}, index) => x - (layout.hours.at(index)?.x ?? 0));
    steps.forEach(step => expect(step).toBeCloseTo(steps.at(0) ?? 0));
    expect(layout.logged).toHaveLength(3);
    expect(getLeastSpace(layout)).toBeGreaterThan(0);
  });
});
