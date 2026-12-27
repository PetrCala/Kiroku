/** How the recap fits its screen, worked out before anything is drawn. */
import {
  getQuestionMinHeight,
  getRecapDensity,
  getTokenWidth,
} from '@components/MorningRecap/recapDensity';

describe('getRecapDensity', () => {
  it.each([
    [
      {width: 390, height: 763},
      {isShort: false, isNarrow: false},
    ],
    [
      {width: 500, height: 732},
      {isShort: false, isNarrow: false},
    ],
    [
      {width: 375, height: 647},
      {isShort: true, isNarrow: false},
    ],
    [
      {width: 320, height: 620},
      {isShort: true, isNarrow: true},
    ],
  ])('of %p', (size, expected) => {
    expect(getRecapDensity(size)).toMatchObject(expected);
  });
});

describe('getQuestionMinHeight', () => {
  // The header takes 114 points, the line 78 and the button 52 with 16 under it.
  it('leaves the question room on the smallest phone without scrolling', () => {
    const density = getRecapDensity({width: 320, height: 640});
    const room = 640 - 114 - 78 - 52 - 16;
    expect(
      getQuestionMinHeight(
        'Anything between 21:00 and 22:55?',
        ['Tap what you had. Each tap adds one.'],
        true,
        density,
      ),
    ).toBeLessThanOrEqual(room);
  });
});

describe('getTokenWidth', () => {
  it('shares the row, up to a limit', () => {
    expect(getTokenWidth(0, 350)).toBe(0);
    expect(getTokenWidth(1, 350)).toBe(84);
    expect(getTokenWidth(4, 350)).toBe(83);
    expect(getTokenWidth(6, 350)).toBe(53.3);
  });

  it('cuts the last one in half when they do not all fit', () => {
    // Seven at 48 would need 372 points.
    const width = getTokenWidth(7, 350);
    expect(width).toBeGreaterThanOrEqual(48);
    const inView = (350 + 6) / (width + 6);
    expect(inView % 1).toBeGreaterThan(0.3);
    expect(inView % 1).toBeLessThan(0.7);
  });
});
