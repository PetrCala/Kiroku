/** What is shown of a figure, and of the parts under a total. */
import {roundFigure, roundParts} from '@screens/Statistics/period/rounding';

/** In tenths, where a sum has no noise. */
const addUp = (parts: number[]) =>
  Math.round(parts.reduce((sum, part) => sum + part, 0) * 10) / 10;

describe('roundParts', () => {
  it.each([
    [[99.5, 100.5], 200, [99.5, 100.5]],
    [[2.25, 6.25], 8.5, [2.3, 6.2]],
    [[430.85, 376.9, 194.7, 18.05], 1020.5, [430.9, 376.9, 194.7, 18]],
    [[2.3, 0, 4.1], 6.4, [2.3, 0, 4.1]],
    [[], 0, []],
  ])('of %j under %d is %j', (parts, total, shown) => {
    expect(roundParts(parts, total)).toEqual(shown);
  });

  it('never shows a part as nothing, and still adds up', () => {
    expect(roundParts([0.04, 10, 0], 10.04)).toEqual([0.1, 9.9, 0]);
    expect(roundParts([0.04, 0.04, 20], 20.08)).toEqual([0.1, 0.1, 19.9]);
  });

  it('is whole where the total is', () => {
    expect(roundParts([5000.5, 7345.2], 12345.7)).toEqual([5001, 7345]);
  });

  it('adds up for any parts', () => {
    // A fixed walk over odd fractions, so a failure can be run again.
    for (let seed = 1; seed < 500; seed += 1) {
      const parts = [0.137, 1.3719, 0.0481, 7.7717].map(
        (step, index) => (step * seed * (index + 1)) % 997,
      );
      const total = parts.reduce((sum, part) => sum + part, 0);
      const shown = roundParts(parts, total);
      expect(addUp(shown)).toBe(roundFigure(total));
      expect(Math.min(...shown)).toBeGreaterThan(0);
    }
  });
});
