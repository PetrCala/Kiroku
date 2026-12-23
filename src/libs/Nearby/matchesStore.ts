import CONST from '@src/CONST';
import DateUtils from '@libs/DateUtils';
import type {NearbyMatch, NearbyMatches} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * The friends who might be nearby, shaped as a `useSyncExternalStore` source
 * (see `useNearbyMatches`).
 *
 * It lives in memory and nowhere else (docs/nearby-join.md, 4.4). Onyx writes
 * every key to disk, and "Kuba was near you" on disk is location history, so
 * these never go into it. The app reads them again after a launch.
 *
 * A match is gone the moment it expires: every read drops the ones that are
 * over, and a timer tells the subscribers when the next one is.
 */

const NO_MATCHES: NearbyMatches = {};

let matches: NearbyMatches = NO_MATCHES;
/**
 * The matches the user has answered or otherwise put an end to, by when each
 * was found. An answer from the server that was on its way at that moment still
 * lists them.
 */
const answered = new Map<UserID, {at: number}>();
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function isValidMatch(match: unknown): match is NearbyMatch {
  if (typeof match !== 'object' || match === null) {
    return false;
  }
  const {at, expires_at: expiresAt, action} = match as Partial<NearbyMatch>;
  return (
    typeof at === 'number' &&
    typeof expiresAt === 'number' &&
    (action === CONST.NEARBY.MATCH_ACTION.INVITE ||
      action === CONST.NEARBY.MATCH_ACTION.ASK)
  );
}

/** The matches that aren't over, or the same object when none of them are. */
function withoutExpired(current: NearbyMatches): NearbyMatches {
  const now = DateUtils.getServerTime();
  const entries = Object.entries(current);
  const running = entries.filter(([, match]) => match.expires_at > now);
  if (running.length === entries.length) {
    return current;
  }
  return running.length > 0 ? Object.fromEntries(running) : NO_MATCHES;
}

function scheduleExpiry(): void {
  clearTimeout(expiryTimer);
  expiryTimer = undefined;
  const ends = Object.values(matches).map(match => match.expires_at);
  if (ends.length === 0) {
    return;
  }
  expiryTimer = setTimeout(
    () => {
      matches = withoutExpired(matches);
      scheduleExpiry();
      listeners.forEach(listener => listener());
    },
    Math.max(0, Math.min(...ends) - DateUtils.getServerTime()),
  );
}

function update(next: NearbyMatches): void {
  if (next === matches) {
    return;
  }
  matches = next;
  scheduleExpiry();
  listeners.forEach(listener => listener());
}

/** Every match that isn't over. The same object until something changes. */
function getMatches(): NearbyMatches {
  matches = withoutExpired(matches);
  return matches;
}

/** Replace them all, as every answer from the server does. */
function setMatches(next: NearbyMatches | null | undefined): void {
  const valid = Object.entries(next ?? {}).filter(
    ([friendID, match]) =>
      isValidMatch(match) && answered.get(friendID)?.at !== match.at,
  );
  update(
    valid.length > 0
      ? withoutExpired(Object.fromEntries(valid))
      : // Emptying an empty list isn't a change.
        clearedMatches(),
  );
}

function clearedMatches(): NearbyMatches {
  return Object.keys(matches).length === 0 ? matches : NO_MATCHES;
}

function clearMatches(): void {
  answered.clear();
  update(clearedMatches());
}

/**
 * Take a match away because of something the user did: they answered it, or
 * want nothing to do with that friend any more. Returns what brings it back,
 * should the server not take the answer.
 */
function answerMatch(friendID: UserID): () => void {
  const match = matches[friendID];
  if (!match) {
    const earlier = answered.get(friendID);
    if (earlier) {
      // Switched off, say, while "Not now" is on its way. If that one fails, the
      // match must not come back.
      answered.set(friendID, {...earlier});
    }
    return () => {};
  }
  const answer = {at: match.at};
  answered.set(friendID, answer);
  const {[friendID]: removed, ...rest} = matches;
  update(rest);
  return () => {
    // Cleared or answered again in the meantime: leave it at that.
    if (answered.get(friendID) !== answer) {
      return;
    }
    answered.delete(friendID);
    update(withoutExpired({...matches, [friendID]: match}));
  };
}

const endedCopies = new WeakMap<NearbyMatch, NearbyMatch>();

/** The match as one that is over. The same object for the same match. */
function asEnded(match: NearbyMatch): NearbyMatch {
  if (match.ended) {
    return match;
  }
  const copy = endedCopies.get(match) ?? {...match, ended: true};
  endedCopies.set(match, copy);
  return copy;
}

/** Note on a match that the user asked to join that friend's session. */
function markAsked(friendID: UserID): void {
  const match = matches[friendID];
  if (!match) {
    return;
  }
  update({...matches, [friendID]: {...match, asked_by_me: true}});
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  answerMatch,
  asEnded,
  clearMatches,
  getMatches,
  markAsked,
  setMatches,
  subscribe,
};
