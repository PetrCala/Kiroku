import {resolveLocalParts} from '@libs/Statistics/localParts';
import type {LedgerSession} from './types';

type SessionLocalParts = {
  /** `yyyy-MM-dd` */
  localDay: string;
  /** 0 to 23 */
  localHour: number;
};

/** What the clock showed at `ts` in `zone`. */
function getLocalParts(
  ts: number,
  zone: string,
): SessionLocalParts | undefined {
  try {
    return resolveLocalParts(ts, zone) ?? undefined;
  } catch {
    // `Intl` throws on a time past the range of `Date`.
    return undefined;
  }
}

/**
 * What the clock showed at a drink's time where the session took place.
 *
 * @param timezone The zone to use when the session doesn't carry one
 */
function readLocalParts(
  session: LedgerSession,
  ts: number,
  timezone: string,
): SessionLocalParts | undefined {
  return getLocalParts(ts, session.timezone ?? timezone);
}

export default readLocalParts;
export {getLocalParts};
