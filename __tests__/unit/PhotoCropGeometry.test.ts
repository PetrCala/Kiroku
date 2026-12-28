/**
 * The arithmetic behind the crop screen. What this pins down: the photo starts
 * out just covering the circle, a drag past its edge drags behind, the wheel
 * zooms the way it's turned, and what's saved is what the circle was around,
 * never anything outside the photo.
 */
import {
  getCircleSize,
  getCoverSize,
  getDraggedOffset,
  getMaskPath,
  getPhotoCrop,
  getWheelZoom,
} from '@components/PhotoCropModal/cropGeometry';

const CIRCLE = 300;
/** A 4000 x 3000 photo over a circle 300 wide. */
const COVER = {width: 400, height: 300};

describe('getCircleSize', () => {
  it('fits the narrower side of a phone and stops growing on a wide screen', () => {
    expect(getCircleSize({width: 393, height: 650})).toBe(361);
    expect(getCircleSize({width: 800, height: 300})).toBe(268);
    expect(getCircleSize({width: 1440, height: 900})).toBe(480);
  });

  it('is never negative', () => {
    expect(getCircleSize({width: 0, height: 0})).toBe(0);
  });
});

describe('getCoverSize', () => {
  it("makes the photo's shorter side as long as the circle is wide", () => {
    expect(getCoverSize({width: 4000, height: 3000}, CIRCLE)).toEqual(COVER);
    expect(getCoverSize({width: 150, height: 600}, CIRCLE)).toEqual({
      width: 300,
      height: 1200,
    });
  });
});

describe('getDraggedOffset', () => {
  it('follows the finger while the photo still covers the circle', () => {
    expect(getDraggedOffset(0, 30, COVER.width, CIRCLE, 1)).toBe(30);
  });

  it('drags behind past the edge, and comes back at full speed', () => {
    expect(getDraggedOffset(50, 10, COVER.width, CIRCLE, 1)).toBeCloseTo(53.5);
    expect(getDraggedOffset(-50, -10, COVER.width, CIRCLE, 1)).toBeCloseTo(
      -53.5,
    );
    expect(getDraggedOffset(60, -5, COVER.width, CIRCLE, 1)).toBe(55);
  });

  it('has further to go once the photo is zoomed in', () => {
    expect(getDraggedOffset(50, 10, COVER.width, CIRCLE, 2)).toBe(60);
  });
});

describe('getPhotoCrop', () => {
  it('keeps the middle when nothing was moved', () => {
    expect(
      getPhotoCrop({scale: 1, offsetX: 0, offsetY: 0}, COVER, CIRCLE),
    ).toEqual({x: 0.125, y: 0, width: 0.75, height: 1});
  });

  it("moves to the photo's left when the photo is pulled right", () => {
    expect(
      getPhotoCrop({scale: 1, offsetX: 50, offsetY: 0}, COVER, CIRCLE),
    ).toEqual({x: 0, y: 0, width: 0.75, height: 1});
  });

  it('keeps a smaller part the further it was zoomed in', () => {
    // Drawn 800 x 600, with its centre 100 left of and 50 below the circle's.
    const crop = getPhotoCrop(
      {scale: 2, offsetX: -100, offsetY: 50},
      COVER,
      CIRCLE,
    );
    expect(crop.x).toBeCloseTo((250 + 100) / 800);
    expect(crop.y).toBeCloseTo((150 - 50) / 600);
    expect(crop.width).toBeCloseTo(300 / 800);
    expect(crop.height).toBeCloseTo(300 / 600);
  });

  it('stays inside a photo that is still on its way back', () => {
    expect(
      getPhotoCrop({scale: 0.8, offsetX: 90, offsetY: -40}, COVER, CIRCLE),
    ).toEqual({x: 0, y: 0, width: 0.75, height: 1});
  });
});

describe('getWheelZoom', () => {
  const wheel = {deltaY: 100, deltaMode: 0, ctrlKey: false};

  it('zooms in when scrolled up and out when scrolled down', () => {
    expect(getWheelZoom({...wheel, deltaY: -100})).toBeGreaterThan(1);
    expect(getWheelZoom(wheel)).toBeLessThan(1);
  });

  it('zooms further for a trackpad pinch and for a wheel that counts lines', () => {
    expect(getWheelZoom({...wheel, ctrlKey: true})).toBeLessThan(
      getWheelZoom(wheel),
    );
    expect(getWheelZoom({...wheel, deltaY: 3, deltaMode: 1})).toBeCloseTo(
      getWheelZoom({...wheel, deltaY: 48}),
    );
  });
});

describe('getMaskPath', () => {
  it('covers the stage and leaves out the circle in its middle', () => {
    expect(getMaskPath({width: 400, height: 600}, CIRCLE)).toBe(
      'M0 0H400V600H0ZM50 300a150 150 0 1 0 300 0a150 150 0 1 0 -300 0Z',
    );
  });
});
