import {
  getSettledPosition,
  getTabPosition,
} from '@components/DrinkingSessionWindow/sessionTabPosition';
import CONST from '@src/CONST';

const ADD = getTabPosition(CONST.SESSION.SCREEN_TABS.ADD);
const DETAILS = getTabPosition(CONST.SESSION.SCREEN_TABS.DETAILS);

describe('getSettledPosition', () => {
  it('switches the tab once a good part of the width is dragged', () => {
    expect(getSettledPosition(0.4, ADD, 0)).toBe(DETAILS);
    expect(getSettledPosition(0.6, DETAILS, 0)).toBe(ADD);
  });

  it('goes back after a short, slow drag', () => {
    expect(getSettledPosition(0.15, ADD, -100)).toBe(ADD);
    expect(getSettledPosition(0.85, DETAILS, 100)).toBe(DETAILS);
  });

  it('takes a short, fast flick as a swipe', () => {
    expect(getSettledPosition(0.05, ADD, -900)).toBe(DETAILS);
    expect(getSettledPosition(0.95, DETAILS, 900)).toBe(ADD);
  });

  it('is taken back by a flick the other way, however far it got', () => {
    expect(getSettledPosition(0.8, ADD, 900)).toBe(ADD);
    expect(getSettledPosition(0.2, DETAILS, -900)).toBe(DETAILS);
  });

  it('stays where it is when nothing was dragged', () => {
    expect(getSettledPosition(ADD, ADD, 0)).toBe(ADD);
    expect(getSettledPosition(DETAILS, DETAILS, 0)).toBe(DETAILS);
  });
});
