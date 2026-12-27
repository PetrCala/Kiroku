import {
  getPageOffset,
  getSessionTabs,
  getSettledPosition,
  getSwipeReach,
  getTabAt,
  getTabPosition,
} from '@components/DrinkingSessionWindow/sessionTabPosition';
import CONST from '@src/CONST';

const {SCREEN_TABS} = CONST.SESSION;
const ADD = getTabPosition(SCREEN_TABS.ADD);
const DETAILS = getTabPosition(SCREEN_TABS.DETAILS);
const EVERYONE = getTabPosition(SCREEN_TABS.EVERYONE);

/** Where a swipe ends when the pager rested, or was heading, there before it. */
const settle = (
  position: number,
  restingPosition: number,
  velocityX: number,
  lastPosition: number,
) =>
  getSettledPosition(
    position,
    restingPosition,
    velocityX,
    getSwipeReach(restingPosition, lastPosition, null),
  );

describe('the tabs of a session screen', () => {
  it('are two, and a third one while the user is out with somebody', () => {
    expect(getSessionTabs(false)).toEqual([
      SCREEN_TABS.ADD,
      SCREEN_TABS.DETAILS,
    ]);
    expect(getSessionTabs(true)).toEqual([
      SCREEN_TABS.ADD,
      SCREEN_TABS.DETAILS,
      SCREEN_TABS.EVERYONE,
    ]);
    getSessionTabs(true).forEach((tab, place) => {
      expect(getTabPosition(tab)).toBe(place);
      expect(getTabAt(place)).toBe(tab);
    });
  });
});

describe('getSettledPosition', () => {
  // With a third tab the first two work as they do without it.
  describe.each([
    ['two', DETAILS],
    ['three', EVERYONE],
  ])('between the first two of %s tabs', (_, last) => {
    it('switches the tab once a good part of the width is dragged', () => {
      expect(settle(0.4, ADD, 0, last)).toBe(DETAILS);
      expect(settle(0.6, DETAILS, 0, last)).toBe(ADD);
    });

    it('goes back after a short, slow drag', () => {
      expect(settle(0.15, ADD, -100, last)).toBe(ADD);
      expect(settle(0.85, DETAILS, 100, last)).toBe(DETAILS);
    });

    it('takes a short, fast flick as a swipe', () => {
      expect(settle(0.05, ADD, -900, last)).toBe(DETAILS);
      expect(settle(0.95, DETAILS, 900, last)).toBe(ADD);
    });

    it('is taken back by a flick the other way, however far it got', () => {
      expect(settle(0.8, ADD, 900, last)).toBe(ADD);
      expect(settle(0.2, DETAILS, -900, last)).toBe(DETAILS);
    });

    it('stays where it is when nothing was dragged', () => {
      expect(settle(ADD, ADD, 0, last)).toBe(ADD);
      expect(settle(DETAILS, DETAILS, 0, last)).toBe(DETAILS);
    });
  });

  it('goes either way from the middle one of three', () => {
    expect(settle(1.4, DETAILS, 0, EVERYONE)).toBe(EVERYONE);
    expect(settle(1.05, DETAILS, -900, EVERYONE)).toBe(EVERYONE);
    expect(settle(0.6, DETAILS, 0, EVERYONE)).toBe(ADD);
    expect(settle(1.8, DETAILS, 900, EVERYONE)).toBe(DETAILS);
  });

  it('goes one tab at a time and never past either end', () => {
    expect(settle(ADD, ADD, -5000, EVERYONE)).toBe(DETAILS);
    expect(settle(EVERYONE, EVERYONE, 5000, EVERYONE)).toBe(DETAILS);
    expect(settle(ADD, ADD, 5000, EVERYONE)).toBe(ADD);
    expect(settle(EVERYONE, EVERYONE, -5000, EVERYONE)).toBe(EVERYONE);
    expect(settle(DETAILS, DETAILS, -5000, DETAILS)).toBe(DETAILS);
  });

  it('goes back or on when caught on the way past another tab', () => {
    const crossing = {low: ADD, high: EVERYONE};
    const reach = getSwipeReach(EVERYONE, EVERYONE, crossing);
    expect(reach).toEqual(crossing);
    expect(getSettledPosition(1.2, EVERYONE, 0, reach)).toBe(ADD);
    expect(getSettledPosition(1.6, EVERYONE, 0, reach)).toBe(EVERYONE);
    expect(getSettledPosition(1.6, EVERYONE, 900, reach)).toBe(ADD);
    expect(getSettledPosition(0.4, EVERYONE, -900, reach)).toBe(EVERYONE);
  });
});

describe('getPageOffset', () => {
  const offsets = (position: number, crossing = false) =>
    [ADD, DETAILS, EVERYONE].map(page =>
      Number(
        getPageOffset(
          page,
          position,
          crossing ? {low: ADD, high: EVERYONE} : null,
        ).toFixed(2),
      ),
    );

  it('lays the tabs side by side', () => {
    expect(offsets(ADD)).toEqual([0, 1, 2]);
    expect(offsets(1.25)).toEqual([-1.25, -0.25, 0.75]);
    expect(offsets(EVERYONE)).toEqual([-2, -1, 0]);
  });

  // It would only flash by, half drawn.
  it('leaves the middle one out on the way from the first to the last', () => {
    expect(offsets(0.5, true)).toEqual([-0.25, 1, 0.75]);
    expect(offsets(1.5, true)).toEqual([-0.75, 1, 0.25]);
  });

  it('is the same at either end of that way as without it', () => {
    [ADD, EVERYONE].forEach(position =>
      offsets(position, true).forEach((offset, page) => {
        const plain = offsets(position)[page];
        expect(Math.abs(offset) < 1).toBe(Math.abs(plain) < 1);
        if (Math.abs(offset) < 1) {
          expect(offset).toBeCloseTo(plain);
        }
      }),
    );
  });
});
