import {getCell, pickCell} from '@libs/Nearby/cell';
import type {Coordinates, NearbyCell} from '@libs/Nearby/cell';

const LAST = 2 ** 15 - 1;
/** The contract stops at 85.05 degrees, one row short of the map's edge. */
const FIRST_ROW = 1;
const PRAGUE: Coordinates = {latitude: 50.0874654, longitude: 14.4212535};
const PRAGUE_CELL: NearbyCell = {z: 15, x: 17696, y: 11100};

/** Degrees that move a place by this many metres. */
const north = (meters: number) => meters / 111320;
const east = (meters: number, latitude: number) =>
  meters / (111320 * Math.cos((latitude * Math.PI) / 180));

/** The latitude and longitude of a square's top left corner. */
function getCorner({x, y}: NearbyCell): Coordinates {
  const n = Math.PI * (1 - (2 * y) / 2 ** 15);
  return {
    latitude: (Math.atan(Math.sinh(n)) * 180) / Math.PI,
    longitude: (x / 2 ** 15) * 360 - 180,
  };
}

describe('getCell', () => {
  it.each<[string, Coordinates, NearbyCell]>([
    ['Prague', PRAGUE, PRAGUE_CELL],
    [
      'the equator and the prime meridian',
      {latitude: 0, longitude: 0},
      {z: 15, x: 16384, y: 16384},
    ],
    [
      'south and west',
      {latitude: -33.4489, longitude: -70.6693},
      {z: 15, x: 9951, y: 19617},
    ],
    [
      'the North Pole, clamped to the map',
      {latitude: 90, longitude: 0},
      {z: 15, x: 16384, y: FIRST_ROW},
    ],
    [
      'the South Pole, clamped to the map',
      {latitude: -90, longitude: 0},
      {z: 15, x: 16384, y: LAST - FIRST_ROW},
    ],
    [
      'just east of the date line',
      {latitude: 10, longitude: -179.9999},
      {z: 15, x: 0, y: 15469},
    ],
    [
      'just west of the date line',
      {latitude: 10, longitude: 179.9999},
      {z: 15, x: LAST, y: 15469},
    ],
    [
      'the date line itself, the same from both sides',
      {latitude: 10, longitude: 180},
      {z: 15, x: 0, y: 15469},
    ],
  ])('%s', (_name, coordinates, expected) => {
    expect(getCell(coordinates)).toEqual(expected);
  });

  it('keeps every row and column on the map', () => {
    for (let latitude = -90; latitude <= 90; latitude += 7.5) {
      for (let longitude = -180; longitude <= 180; longitude += 15) {
        const {x, y} = getCell({latitude, longitude});
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(LAST);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(LAST);
      }
    }
  });
});

describe('pickCell', () => {
  const corner = getCorner(PRAGUE_CELL);
  /** So many metres outside the square, west of it and north of it. */
  const outside = (west: number, up: number): Coordinates => ({
    latitude: corner.latitude + north(up),
    longitude: corner.longitude - east(west, corner.latitude),
  });

  it('is the square itself when none was sent', () => {
    expect(pickCell(PRAGUE, undefined)).toEqual(PRAGUE_CELL);
  });

  it('stays the same for somebody sitting on an edge', () => {
    const middle = getCorner({...PRAGUE_CELL, y: PRAGUE_CELL.y + 0.5});
    let last = pickCell(middle, undefined);
    const first = last;
    // The position wanders some 60 metres to either side.
    [-60, 60, -40, 55, -60, 60].forEach(meters => {
      last = pickCell(
        {
          latitude: middle.latitude,
          longitude: middle.longitude + east(meters, middle.latitude),
        },
        last,
      );
      expect(last).toEqual(first);
    });
  });

  it('stays the same for somebody sitting on a corner', () => {
    let last: NearbyCell | undefined;
    const seen = new Set<string>();
    [
      [50, 50],
      [-50, 50],
      [50, -50],
      [-50, -50],
      [70, 70],
      [-70, -70],
    ].forEach(([west, up]) => {
      last = pickCell(outside(west, up), last);
      seen.add(`${last.x},${last.y}`);
    });
    expect(seen.size).toBe(1);
  });

  it('changes once the place is clearly outside', () => {
    expect(pickCell(outside(140, -200), PRAGUE_CELL)).toEqual(PRAGUE_CELL);
    expect(pickCell(outside(160, -200), PRAGUE_CELL)).toEqual({
      ...PRAGUE_CELL,
      x: PRAGUE_CELL.x - 1,
    });
  });

  it('measures past a corner in a straight line', () => {
    // 120 metres each way is about 170 from the corner.
    expect(pickCell(outside(120, 120), PRAGUE_CELL)).toEqual({
      z: 15,
      x: PRAGUE_CELL.x - 1,
      y: PRAGUE_CELL.y - 1,
    });
  });

  it('goes the short way across the date line', () => {
    const last: NearbyCell = {z: 15, x: LAST, y: 16384};
    expect(
      pickCell({latitude: -0.001, longitude: -180 + east(50, 0)}, last),
    ).toEqual(last);
    expect(
      pickCell({latitude: -0.001, longitude: -180 + east(300, 0)}, last),
    ).toEqual({z: 15, x: 0, y: 16384});
  });
});
