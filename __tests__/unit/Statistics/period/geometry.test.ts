/** The arithmetic of the charts (src/components/Statistics/period/chart). */
import {
  getBarIndexAt,
  getBarPaths,
  getBarSlot,
  getFittingLabels,
  getTicks,
  MIN_BAR_GAP,
} from '@components/Statistics/period/chart/geometry';
import type {ChartBar} from '@components/Statistics/period/chart/geometry';

const bar = (
  key: string,
  parts: ChartBar['parts'],
  state: ChartBar['state'] = 'counted',
): ChartBar => ({key, parts, state});

const FRAME = {width: 300, height: 100, max: 10};

describe('getTicks', () => {
  it.each([
    [0, []],
    [1, [0.5, 1]],
    [3, [1, 2, 3]],
    [7, [2, 4, 6]],
    [11.5, [5, 10]],
    [42, [20, 40]],
    [160, [50, 100, 150]],
    [999, [500]],
  ])('draws round numbers up to %d', (max, ticks) => {
    expect(getTicks(max)).toEqual(ticks);
  });

  it('draws one to three lines whatever the tallest bar', () => {
    for (let max = 0.3; max < 5000; max *= 1.13) {
      const ticks = getTicks(max);
      expect(ticks.length).toBeGreaterThanOrEqual(1);
      expect(ticks.length).toBeLessThanOrEqual(3);
      expect(Math.max(...ticks)).toBeLessThanOrEqual(max + 1e-6);
    }
  });
});

describe('bars', () => {
  it('keeps two pixels between bars, however many there are', () => {
    [7, 12, 26, 31, 36].forEach(count => {
      const first = getBarSlot(0, count, 310);
      const second = getBarSlot(1, count, 310);
      expect(second.x - (first.x + first.width)).toBeGreaterThanOrEqual(
        MIN_BAR_GAP - 1e-6,
      );
      expect(first.x).toBeGreaterThanOrEqual(0);
    });
  });

  it('takes the whole column as the target', () => {
    expect(getBarIndexAt(0, 30, 300)).toBe(0);
    expect(getBarIndexAt(19.9, 30, 300)).toBe(1);
    expect(getBarIndexAt(-20, 30, 300)).toBe(0);
    expect(getBarIndexAt(900, 30, 300)).toBe(29);
  });

  it('draws one path for each colour', () => {
    const bars = [
      bar('a', [
        {tone: 1, value: 4},
        {tone: 2, value: 6},
      ]),
      bar('b', [{tone: 1, value: 3}]),
    ];
    const paths = getBarPaths(bars, FRAME, [0, 1]);
    expect(paths.map(({tone}) => tone)).toEqual([1, 2]);
    // Two shapes in the first colour, each closed once.
    expect(paths[0].d.match(/Z/g)).toHaveLength(2);
  });

  it('keeps the bars that are not whole apart from the others', () => {
    const bars = [
      bar('whole', [{tone: 1, value: 4}]),
      {...bar('running', [{tone: 1, value: 3}]), isPartial: true},
    ];
    const paths = getBarPaths(bars, FRAME, [0, 1]);
    expect(paths.map(({tone, isPartial}) => [tone, isPartial])).toEqual([
      [1, false],
      [1, true],
    ]);
  });

  it('marks a counted day with nothing in it, and leaves the others empty', () => {
    const bars = [
      bar('dry', []),
      bar('upcoming', [], 'upcoming'),
      bar('untracked', [], 'untracked'),
      bar('blackout', [{tone: 4, value: 0}]),
    ];
    const paths = getBarPaths(bars, FRAME, [0, 1, 2, 3], {zeroTone: 0});
    expect(paths.map(({tone, d}) => [tone, d.match(/Z/g)?.length])).toEqual([
      [0, 1],
      [4, 1],
    ]);
  });
});

describe('getFittingLabels', () => {
  const years = (count: number, step: number) =>
    Array.from({length: count}, (_, index) => ({
      index: index * step,
      text: String(2015 + index),
    }));

  it('keeps every label where there is room', () => {
    expect(getFittingLabels(years(4, 12), 48, 330, 11)).toHaveLength(4);
  });

  it('thins them evenly and keeps the newest', () => {
    const kept = getFittingLabels(years(12, 1), 12, 200, 11);
    expect(kept.at(-1)?.text).toBe('2026');
    const steps = kept.slice(1).map(({index}, at) => index - kept[at].index);
    expect(new Set(steps).size).toBe(1);
  });

  it('gives up a crowded first label and not every second one', () => {
    const labels = [
      {index: 0, text: '2024'},
      {index: 1, text: '2025'},
      {index: 13, text: '2026'},
    ];
    expect(getFittingLabels(labels, 25, 330, 11).map(({text}) => text)).toEqual(
      ['2025', '2026'],
    );
  });
});
