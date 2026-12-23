import CONST from '@src/CONST';

/**
 * The square of the map a phone is in: a standard web map tile
 * (docs/nearby-join.md, 4.1). It is all that ever leaves the phone.
 */
type NearbyCell = {
  /** The zoom level, which sets the size of the square */
  z: number;

  /** The column, counted east from the date line */
  x: number;

  /** The row, counted south from the top of the map */
  y: number;
};

/** A place, in degrees. Never leaves `getNearbyCell`. */
type Coordinates = {
  /** Degrees north */
  latitude: number;

  /** Degrees east */
  longitude: number;
};

const {CELL_ZOOM, MAX_LATITUDE, STAY_MARGIN_METERS} = CONST.NEARBY;

/** How many squares there are in one row, and in one column. */
const CELLS_PER_SIDE = 2 ** CELL_ZOOM;
const EQUATOR_METERS = 40075016.686;

function clampLatitude(latitude: number): number {
  return Math.min(MAX_LATITUDE, Math.max(-MAX_LATITUDE, latitude));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Where a place is on the map, counted in squares from its top left corner. */
function getMapPosition({latitude, longitude}: Coordinates): {
  x: number;
  y: number;
} {
  const lat = toRadians(clampLatitude(latitude));
  return {
    x: ((longitude + 180) / 360) * CELLS_PER_SIDE,
    y:
      ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) *
      CELLS_PER_SIDE,
  };
}

/** The square a place is in. */
function getCell(coordinates: Coordinates): NearbyCell {
  const position = getMapPosition(coordinates);
  // 180 degrees east is the same line as 180 degrees west, so it wraps.
  const column = Math.floor(position.x) % CELLS_PER_SIDE;
  return {
    z: CELL_ZOOM,
    x: (column + CELLS_PER_SIDE) % CELLS_PER_SIDE,
    y: Math.floor(position.y),
  };
}

/** How far a place is outside a square, in metres. Zero inside it. */
function getMetersOutside(coordinates: Coordinates, cell: NearbyCell): number {
  const position = getMapPosition(coordinates);
  // From the middle of the square, the short way round the globe.
  let fromMiddleX = Math.abs(position.x - (cell.x + 0.5)) % CELLS_PER_SIDE;
  if (fromMiddleX > CELLS_PER_SIDE / 2) {
    fromMiddleX = CELLS_PER_SIDE - fromMiddleX;
  }
  const fromMiddleY = Math.abs(position.y - (cell.y + 0.5));
  const outside = Math.hypot(
    Math.max(0, fromMiddleX - 0.5),
    Math.max(0, fromMiddleY - 0.5),
  );
  const metersPerCell =
    (EQUATOR_METERS / CELLS_PER_SIDE) *
    Math.cos(toRadians(clampLatitude(coordinates.latitude)));
  return outside * metersPerCell;
}

/**
 * The square to send: the one sent last while the phone is in it or only just
 * outside, otherwise the one it is in now. Without this somebody sitting on an
 * edge would flip between two squares, and between four on a corner, and run
 * out of the moves the server allows in an evening.
 */
function pickCell(
  coordinates: Coordinates,
  lastSentCell: NearbyCell | undefined,
): NearbyCell {
  if (
    lastSentCell &&
    getMetersOutside(coordinates, lastSentCell) < STAY_MARGIN_METERS
  ) {
    return lastSentCell;
  }
  return getCell(coordinates);
}

export {getCell, pickCell};
export type {Coordinates, NearbyCell};
