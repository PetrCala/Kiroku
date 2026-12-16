import {getSwipedTab} from '@components/DrinkingSessionWindow/SessionTabSwipeArea';
import CONST from '@src/CONST';

const {ADD, DETAILS} = CONST.SESSION.SCREEN_TABS;

describe('getSwipedTab', () => {
  it('moves from Add to Details on a left swipe', () => {
    expect(getSwipedTab(ADD, -80, 0)).toBe(DETAILS);
  });

  it('moves from Details to Add on a right swipe', () => {
    expect(getSwipedTab(DETAILS, 80, 0)).toBe(ADD);
  });

  it('takes a short, fast flick as a swipe', () => {
    expect(getSwipedTab(ADD, -30, -900)).toBe(DETAILS);
    expect(getSwipedTab(DETAILS, 30, 900)).toBe(ADD);
  });

  it('leaves a right swipe on Add to the card, which goes back home', () => {
    expect(getSwipedTab(ADD, 120, 900)).toBeNull();
  });

  it('does nothing on a left swipe on Details', () => {
    expect(getSwipedTab(DETAILS, -120, -900)).toBeNull();
  });

  it('does nothing on a short, slow drag', () => {
    expect(getSwipedTab(ADD, -40, -100)).toBeNull();
    expect(getSwipedTab(DETAILS, 40, 100)).toBeNull();
  });

  it('ignores a fling against the direction of the drag', () => {
    expect(getSwipedTab(ADD, 30, -900)).toBeNull();
  });
});
