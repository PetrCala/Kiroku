import {AppState} from 'react-native';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedEntries, JoinedSessionId} from '@src/types/onyx';

/**
 * Whether what this device holds of the sessions in a link
 * (`joinedEntries_<joinedID>`) is how they are now: it has read them since it was
 * last offline or in the background, and from then on every change to them is
 * pushed. Shaped as a `useSyncExternalStore` source (see `useJoinedEntriesAge`).
 *
 * In memory only. After the app was closed nobody knows what it has missed.
 */

/** What came of a read, as far as this is concerned. */
type ReadResult = {kind: string};

const currentLinks = new Set<JoinedSessionId>();

/** The links whose last read failed. */
const failedLinks = new Set<JoinedSessionId>();

/** The reads that are out, one for a link at most. */
const reads = new Map<JoinedSessionId, Promise<ReadResult>>();

/** The links to be read once more after the read that is out. */
const overtakenLinks = new Set<JoinedSessionId>();

const listeners = new Set<() => void>();

/** Whoever shows a link and reads it again when it turns out to be behind. */
const behindListeners = new Map<JoinedSessionId, Set<() => void>>();

function emit(): void {
  listeners.forEach(listener => listener());
}

/** From here on the device may miss changes, whichever link they're in. */
function expireAll(): void {
  // An answer that is still on its way says nothing of what comes after it.
  reads.clear();
  overtakenLinks.clear();
  currentLinks.clear();
  failedLinks.clear();
  emit();
}

let isOffline = false;
Onyx.connectWithoutView({
  key: ONYXKEYS.NETWORK,
  callback: network => {
    const wasOffline = isOffline;
    isOffline = !!network?.shouldForceOffline || !!network?.isOffline;
    if (!isOffline || wasOffline) {
      return;
    }
    expireAll();
  },
});

// Pushes don't reach an app that sleeps. Not when it's only covered for a moment
// (`inactive`), since they do then.
AppState.addEventListener('change', state => {
  if (state !== CONST.APP_STATE.BACKGROUND) {
    return;
  }
  expireAll();
});

/**
 * The same for one link, for somebody who isn't in it and is pushed nothing:
 * what they read is current while they look at it, and no longer.
 */
function expire(joinedID: JoinedSessionId): void {
  reads.delete(joinedID);
  overtakenLinks.delete(joinedID);
  currentLinks.delete(joinedID);
  failedLinks.delete(joinedID);
  emit();
}

/** Have a link read again by whoever shows it, unless a read is out already. */
function askAgain(joinedID: JoinedSessionId): void {
  if (reads.has(joinedID)) {
    return;
  }
  behindListeners.get(joinedID)?.forEach(listener => listener());
}

/**
 * Somebody has joined, and what's read of them isn't pushed. Have the link read
 * by whoever shows it, once more after a read that is out already: that one may
 * have been answered before they came. Each join asks once, and the read it
 * leads to asks for nothing.
 */
function askForNewcomer(joinedID: JoinedSessionId): void {
  if (reads.has(joinedID)) {
    overtakenLinks.add(joinedID);
    return;
  }
  askAgain(joinedID);
}

/**
 * Hear that a link this device isn't up to date with has to be read again: a push
 * for it got here, so the server can be reached after all (`notePush`), the
 * answer to an older read came last, or somebody joined. One call for each of
 * those at most, and none for a read that failed, so nothing here goes round in
 * circles.
 */
function onBehind(joinedID: JoinedSessionId, listener: () => void): () => void {
  const forLink = behindListeners.get(joinedID) ?? new Set();
  behindListeners.set(joinedID, forLink.add(listener));
  return () => {
    forLink.delete(listener);
  };
}

/**
 * Read the sessions of a link with `read`, or wait for the read that is out
 * already: several places ask at the same moment. A change that is pushed
 * meanwhile isn't lost, since the read is then made again
 * (`RepeatOvertakenRead`).
 */
function readOnce<TResult extends ReadResult>(
  joinedID: JoinedSessionId,
  read: () => Promise<TResult>,
): Promise<TResult> {
  const running = reads.get(joinedID);
  if (running) {
    return running as Promise<TResult>;
  }
  const started = read().then(result => {
    if (reads.get(joinedID) !== started) {
      // What it brought has just replaced what a later read did.
      if (result.kind === 'ok' && currentLinks.delete(joinedID)) {
        emit();
        askAgain(joinedID);
      }
      return result;
    }
    reads.delete(joinedID);
    const isOvertaken = overtakenLinks.delete(joinedID);
    // One that failed leaves it open what the device has missed.
    if (result.kind === 'ok') {
      currentLinks.add(joinedID);
      failedLinks.delete(joinedID);
    } else {
      currentLinks.delete(joinedID);
      failedLinks.add(joinedID);
    }
    emit();
    if (isOvertaken && result.kind === 'ok') {
      askAgain(joinedID);
    }
    return result;
  });
  reads.set(joinedID, started);
  return started;
}

function isCurrent(joinedID: JoinedSessionId | undefined): boolean {
  return !!joinedID && currentLinks.has(joinedID);
}

function hasFailed(joinedID: JoinedSessionId | undefined): boolean {
  return !!joinedID && failedLinks.has(joinedID);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The link an update adds to the sessions of, if it does. A read replaces them. */
function getPushedLink({
  key,
  onyxMethod,
}: OnyxUpdate): JoinedSessionId | undefined {
  const prefix = ONYXKEYS.COLLECTION.JOINED_ENTRIES;
  return onyxMethod === Onyx.METHOD.MERGE && key.startsWith(prefix)
    ? key.slice(prefix.length)
    : undefined;
}

/**
 * `updates` as they're to be stored: a push says of one person how they are now,
 * and nothing of the others. So the time it brings is the link's only while the
 * link is current, and an older one stays until all of it is read.
 */
function withoutPushedAge(updates: OnyxUpdate[]): OnyxUpdate[] {
  return updates.map(update => {
    const joinedID = getPushedLink(update);
    if (joinedID === undefined || !update.value || isCurrent(joinedID)) {
      return update;
    }
    const value = {...(update.value as JoinedEntries)};
    delete value.as_of;
    return {...update, value} as OnyxUpdate;
  });
}

/** A push is stored. One that finds its link old has it read again. */
function notePush(updates: OnyxUpdate[]): void {
  new Set(updates.map(getPushedLink)).forEach(joinedID => {
    if (joinedID === undefined || isCurrent(joinedID)) {
      return;
    }
    askAgain(joinedID);
  });
}

export {
  askForNewcomer,
  expire,
  hasFailed,
  isCurrent,
  notePush,
  onBehind,
  readOnce,
  subscribe,
  withoutPushedAge,
};
