import getCurrentPosition from '@libs/getCurrentPosition';
import CONST from '@src/CONST';
import {pickCell} from './cell';
import type {NearbyCell} from './cell';

/**
 * What a reading came to: a square, or why there is none.
 * - `rough`: the position is too vague to name a square. That's what a phone
 *   gives when precise location is off for Kiroku.
 * - `none`: no position, or one that isn't to be trusted.
 */
type NearbyCellReading =
  {status: 'ok'; cell: NearbyCell} | {status: 'rough'} | {status: 'none'};

/**
 * Read the position once and turn it into the square to send.
 *
 * The coordinates end here. They are rounded and forgotten, and nothing but the
 * square may leave this function: not to Onyx, a log, a breadcrumb or an error
 * report. The caller must have checked the permission.
 */
async function getNearbyCell(
  lastSentCell: NearbyCell | undefined,
): Promise<NearbyCellReading> {
  const position = await getCurrentPosition();
  if (
    !position ||
    position.isMocked ||
    Date.now() - position.timestamp > CONST.NEARBY.MAX_FIX_AGE_MS
  ) {
    return {status: 'none'};
  }
  // A position that doesn't say how good it is could be anywhere.
  if (
    position.accuracy === undefined ||
    position.accuracy > CONST.NEARBY.MAX_FIX_ACCURACY_METERS
  ) {
    return {status: 'rough'};
  }
  return {status: 'ok', cell: pickCell(position, lastSentCell)};
}

export default getNearbyCell;
export type {NearbyCellReading};
