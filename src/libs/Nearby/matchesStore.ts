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
 * over, and a timer tells the subscribers when the next one is. It is also gone
 * once the user is done with it (`Answer`).
 */

/**
 * That the user is done with a friend, and since when, by the server's clock.
 * They answered the match or that friend's invite, switched the friend off,
 * unfriended or blocked them.
 *
 * It covers every match found up to then, also one that isn't here yet: a list
 * on its way may still bring it. One found after that is news and always shows.
 * Otherwise a friend could invite the user, be turned down, and then look for
 * them without the user ever hearing of it.
 */
type Answer = {
  friendID: UserID;
  at: number;

  /** False while the server may still refuse it, which would undo it. */
  isCertain: boolean;
};

const NO_MATCHES: NearbyMatches = {};

/** The matches as the server last listed them. */
let listed: NearbyMatches = NO_MATCHES;
/** Those of them that the user isn't done with. */
let matches: NearbyMatches = NO_MATCHES;
const answers = new Set<Answer>();
/** The matches the server was told to put away, by when each was found. */
const dismissed = new Map<UserID, number>();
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
  matches = next;
  scheduleExpiry();
  listeners.forEach(listener => listener());
}

/** What the user did that puts an end to this match. */
function getAnswersTo(friendID: UserID, match: NearbyMatch): Answer[] {
  return [...answers].filter(
    answer => answer.friendID === friendID && match.at <= answer.at,
  );
}

/** Work out again what there is to show. No news if that comes to the same. */
function refresh(): void {
  const next = withoutExpired(
    Object.fromEntries(
      Object.entries(listed).filter(
        ([friendID, match]) => getAnswersTo(friendID, match).length === 0,
      ),
    ),
  );
  const friendIDs = Object.keys(next);
  const isSame =
    friendIDs.length === Object.keys(matches).length &&
    friendIDs.every(friendID => next[friendID] === matches[friendID]);
  if (!isSame) {
    update(next);
  }
}

/** Every match that isn't over. The same object until something changes. */
function getMatches(): NearbyMatches {
  matches = withoutExpired(matches);
  return matches;
}

/** Replace them all, as every answer from the server does. */
function setMatches(next: NearbyMatches | null | undefined): void {
  listed = Object.fromEntries(
    Object.entries(next ?? {}).filter(([, match]) => isValidMatch(match)),
  );
  refresh();
}

/** Forget the matches, and what the user did about them. */
function clearMatches(): void {
  answers.clear();
  dismissed.clear();
  listed = NO_MATCHES;
  refresh();
}

function addAnswer(friendID: UserID, isCertain: boolean): Answer {
  const answer = {
    friendID,
    // The clock here may be a little behind the server's. A match the user
    // could already see is covered either way.
    at: Math.max(DateUtils.getServerTime(), listed[friendID]?.at ?? 0),
    isCertain,
  };
  answers.add(answer);
  refresh();
  return answer;
}

/**
 * The user is done with this friend for now, whatever the server says: takes
 * their match away, and keeps away one that was found before this moment.
 */
function answerMatch(friendID: UserID): void {
  addAnswer(friendID, true);
}

/**
 * The same while the answer is on its way to the server. It has to be confirmed
 * once the server has taken it. Taken back, it leaves the matches as the server
 * listed them last, unless something else the user did covers them.
 */
function startAnswer(friendID: UserID): {
  confirm: () => void;
  takeBack: () => void;
} {
  const answer = addAnswer(friendID, false);
  return {
    confirm: () => {
      answer.isCertain = true;
    },
    takeBack: () => {
      answers.delete(answer);
      refresh();
    },
  };
}

/**
 * The friends whose match the server still lists though the user is done with
 * it, and hasn't been told to put away.
 */
function getFriendsToDismiss(): UserID[] {
  return Object.entries(withoutExpired(listed))
    .filter(
      ([friendID, match]) =>
        dismissed.get(friendID) !== match.at &&
        getAnswersTo(friendID, match).some(({isCertain}) => isCertain),
    )
    .map(([friendID]) => friendID);
}

/**
 * Note that the server is being told to put this friend's match away. Once is
 * enough: a list that was on its way may still have it. Returns what forgets
 * that again, for when the request fails.
 */
function noteDismissal(friendID: UserID): () => void {
  const at = listed[friendID]?.at;
  if (at === undefined) {
    return () => {};
  }
  dismissed.set(friendID, at);
  return () => {
    if (dismissed.get(friendID) === at) {
      dismissed.delete(friendID);
    }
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
  listed = {...listed, [friendID]: {...match, asked_by_me: true}};
  refresh();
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
  getFriendsToDismiss,
  getMatches,
  markAsked,
  noteDismissal,
  setMatches,
  startAnswer,
  subscribe,
};
