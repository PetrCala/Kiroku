/**
 * The arithmetic behind the photo viewer's gestures. A phone has to check how
 * they feel; this pins down what they land on: a photo is fitted whole, a zoomed
 * photo can't be moved past its edges, a drag picks one job when it starts, a
 * swipe turns at most one page, a drag down closes only when it's far or fast
 * enough, and a photo let go of to close is gone quickly.
 */
import {
  clampOffset,
  getCloseDuration,
  getFittedSize,
  getMaxOffset,
  getPageDrag,
  getPanMode,
  getPinchOffset,
  getSettledIndex,
  PAN_MODE,
  shouldDismiss,
} from '@components/SessionPhotoViewer/viewerGeometry';

const STAGE = {width: 375, height: 600};

describe('getFittedSize', () => {
  it('fits a wide photo to the width and a tall one to the height', () => {
    expect(getFittedSize({width: 4000, height: 2000}, STAGE)).toEqual({
      width: 375,
      height: 187.5,
    });
    expect(getFittedSize({width: 1000, height: 4000}, STAGE)).toEqual({
      width: 150,
      height: 600,
    });
  });

  it('fills the stage when the photo has no known size', () => {
    expect(getFittedSize({width: 0, height: 0}, STAGE)).toEqual(STAGE);
    expect(getFittedSize(undefined, STAGE)).toEqual(STAGE);
  });
});

describe('moving a zoomed photo', () => {
  it('lets a photo move until its edge meets the stage', () => {
    // 375 wide at 2x is 750, so 187.5 past each side.
    expect(getMaxOffset(375, 375, 2)).toBe(187.5);
    expect(clampOffset(500, 375, 375, 2)).toBe(187.5);
    expect(clampOffset(-500, 375, 375, 2)).toBe(-187.5);
  });

  it('keeps a photo centred while it is still smaller than the stage', () => {
    // 187.5 high at 2x is 375, under the 600 of the stage.
    expect(getMaxOffset(187.5, 600, 2)).toBe(0);
    expect(clampOffset(80, 187.5, 600, 2)).toBe(0);
  });

  it('keeps the point under the fingers there while pinching', () => {
    // Pinching 2x on a point 100 right of the centre moves the photo 100 left,
    // so that point stays where it was.
    expect(getPinchOffset(100, 100, 0, 1, 2)).toBe(-100);
    // Moving both fingers 30 further along moves the photo with them.
    expect(getPinchOffset(100, 130, 0, 1, 2)).toBe(-70);
    // Pinching further from an already zoomed photo.
    expect(getPinchOffset(100, 100, -100, 2, 4)).toBe(-300);
  });
});

describe('what a drag does', () => {
  it('moves a zoomed photo whatever the direction', () => {
    expect(getPanMode(20, 0, 2, 3)).toBe(PAN_MODE.MOVE);
    expect(getPanMode(0, 20, 2, 3)).toBe(PAN_MODE.MOVE);
  });

  it('turns the page sideways, and only with more than one photo', () => {
    expect(getPanMode(-20, 5, 1, 3)).toBe(PAN_MODE.PAGE);
    expect(getPanMode(-20, 5, 1, 1)).toBe(PAN_MODE.NONE);
  });

  it('pulls the photo away downwards and does nothing upwards', () => {
    expect(getPanMode(5, 20, 1, 3)).toBe(PAN_MODE.DISMISS);
    expect(getPanMode(5, -20, 1, 3)).toBe(PAN_MODE.NONE);
  });

  it('holds back a drag past the first or the last photo', () => {
    expect(getPageDrag(100, 0, 3)).toBeCloseTo(35);
    expect(getPageDrag(-100, 2, 3)).toBeCloseTo(-35);
    expect(getPageDrag(-100, 0, 3)).toBe(-100);
  });
});

describe('getSettledIndex', () => {
  it('turns one page after a long drag', () => {
    expect(getSettledIndex(0, 3, -200, 0, 375)).toBe(1);
    expect(getSettledIndex(1, 3, 200, 0, 375)).toBe(0);
  });

  it('stays on a short slow drag', () => {
    expect(getSettledIndex(1, 3, -50, -100, 375)).toBe(1);
  });

  it('turns on a short flick, and stays on a flick back', () => {
    expect(getSettledIndex(1, 3, -40, -900, 375)).toBe(2);
    expect(getSettledIndex(1, 3, -200, 900, 375)).toBe(1);
  });

  it('never runs past the first or the last photo', () => {
    expect(getSettledIndex(0, 3, 300, 900, 375)).toBe(0);
    expect(getSettledIndex(2, 3, -300, -900, 375)).toBe(2);
  });
});

describe('shouldDismiss', () => {
  it('closes on a long or fast drag down only', () => {
    expect(shouldDismiss(150, 0)).toBe(true);
    expect(shouldDismiss(30, 1200)).toBe(true);
    expect(shouldDismiss(60, 200)).toBe(false);
  });
});

describe('getCloseDuration', () => {
  it('keeps the speed of a fast throw', () => {
    // 450 left at 3000 pt/s.
    expect(getCloseDuration(450, 3000)).toBe(150);
  });

  it('flies a slow drag off quickly all the same', () => {
    expect(getCloseDuration(300, 0)).toBe(150);
    expect(getCloseDuration(600, 100)).toBe(200);
  });

  it('never cuts to the end at once', () => {
    expect(getCloseDuration(100, 9000)).toBe(100);
    expect(getCloseDuration(-20, 0)).toBe(100);
  });
});
