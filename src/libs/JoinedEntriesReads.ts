import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {JoinedSessionId} from '@src/types/onyx';

/**
 * Whether what this device holds of the sessions in a link
 * (`joinedEntries_<joinedID>`) is how they are now: it has read them since it was
 * last offline, and from then on every change to them is pushed. Shaped as a
 * `useSyncExternalStore` source (see `useJoinedRows`).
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

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach(listener => listener());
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
    // An answer that is still on its way says nothing of what comes after it.
    reads.clear();
    currentLinks.clear();
    failedLinks.clear();
    emit();
  },
});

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
      return result;
    }
    reads.delete(joinedID);
    // One that failed leaves it open what the device has missed.
    if (result.kind === 'ok') {
      currentLinks.add(joinedID);
      failedLinks.delete(joinedID);
    } else {
      currentLinks.delete(joinedID);
      failedLinks.add(joinedID);
    }
    emit();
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

export {hasFailed, isCurrent, readOnce, subscribe};
