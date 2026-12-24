import {resolveLocalParts} from '@libs/Statistics/localParts';
import {isStoredLocalParts} from '@libs/Statistics/sessionTimeParts';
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
 * What the clock showed at a drink's time where the session took place. The
 * values saved with the session are used when they belong to its zone, because
 * every one of them can spare an `Intl` call, which is slow on Hermes.
 *
 * @param timezone The zone to use when the session doesn't carry one
 */
function readLocalParts(
  session: LedgerSession,
  ts: number,
  timezone: string,
): SessionLocalParts | undefined {
  const zone = session.timezone ?? timezone;
  if ('drinksTimeParts' in session && session.drinksTimeParts?.tz === zone) {
    // Persisted data: the map or the entry may be missing or malformed.
    const stored: unknown = session.drinksTimeParts.byTs?.[ts];
    if (isStoredLocalParts(stored)) {
      return {localDay: stored.d, localHour: stored.h};
    }
  }
  return getLocalParts(ts, zone);
}

export default readLocalParts;
export {getLocalParts};
