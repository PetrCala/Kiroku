import type {OnyxMultiSetInput, OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import Log from '@libs/Log';
import {withChangesInReplacedObjects} from '@libs/ReplacedObjects';
import ONYXKEYS from '@src/ONYXKEYS';

// In this file we manage a queue of Onyx updates while the SequentialQueue is processing. There are functions to get the updates and clear the queue after saving the updates in Onyx.
//
// An answered write leaves the persisted request queue before its updates are
// applied, so nothing would send it again. Each batch of updates is therefore
// kept in storage too, under a key of its own, from before its write is dropped
// until it is applied. An app closed in between finds the batches at its next
// launch and applies them when the request queue drains.
//
// A stored batch is its updates and nothing more. `storedFirst` needs no record:
// a batch is stored only after what it has to follow. `storedAfter` is a
// function, so it is lost with the run that queued it. It records what the data
// proves (`SessionHistory`), and with less on record the history is read again.
//
// A flush applies every answer in one `Onyx.update`, so nobody sees the state
// between two of them: app open's answer, say, without the friend removed while
// it was on its way. The later answer then changes what the earlier one replaced,
// which takes `withChangesInReplacedObjects` to end up in storage too.

// What describes the launch under way, which every launch starts over
// (`App.resetBootstrapStateForColdLaunch`). Restored batches must not set it:
// they would say this launch's app open has answered.
const PER_LAUNCH_KEYS = new Set<string>([
  ONYXKEYS.IS_LOADING_APP,
  ONYXKEYS.USER_DATA_HYDRATED,
  ONYXKEYS.SYNCED_AS_OF,
  ONYXKEYS.APP_LOADING_TEXT,
]);

/** A batch's copy in storage. */
type StoredCopy = {
  key: `${typeof ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES}${string}`;

  /** Settles once the copy is written */
  written: Promise<unknown>;
};

let queuedOnyxUpdates: OnyxUpdate[] = [];

// The copies of the batches in `queuedOnyxUpdates`.
let queuedCopies: StoredCopy[] = [];

// What the queued updates prove once they are stored, in the order queued.
let queuedStoredAfter: Array<() => OnyxUpdate[]> = [];

// Writes the queued updates must not be applied ahead of, while they are still
// on their way to storage.
let unsettledStoredFirst: Array<Promise<unknown>> = [];

// Updates that left the queue and wait for such a write, one batch per flush,
// until they are handed to Onyx. Not applied yet, so still counted as queued.
let heldBackUpdates: OnyxUpdate[][] = [];

// What the last of those batches waits for. A later flush lines up behind it.
let applyGate: Promise<unknown> | undefined;

// Settles once every flush so far has stored its updates and what they prove.
let flushing: Promise<void> | undefined;

// How many times `clear` has run. What was under way before one is dropped.
let clearCount = 0;

// Names the copies. Starts at the time, so a run does not reuse the names of an
// earlier one, and goes up, so the copies can be put back in order.
let lastCopyID = Date.now();

/** Writes a batch's copy, once `after` has settled. */
function storeCopy(updates: OnyxUpdate[], after: Promise<unknown>): StoredCopy {
  lastCopyID += 1;
  const key =
    `${ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES}${lastCopyID}` as const;
  const clearsBefore = clearCount;
  const written = after
    .then(() =>
      clearsBefore === clearCount ? Onyx.set(key, updates) : undefined,
    )
    // Not worth holding the request queue for: this run still has the batch.
    .catch((error: unknown) =>
      Log.warn('[QueuedOnyxUpdates] Could not store a batch', {error}),
    );
  return {key, written};
}

/** Removes copies that are no longer needed, after they have been written. */
function dropCopies(copies: StoredCopy[]) {
  if (copies.length === 0) {
    return;
  }
  Promise.all(copies.map(copy => copy.written)).then(() =>
    Onyx.multiSet(
      Object.fromEntries(
        copies.map(copy => [copy.key, null]),
      ) as OnyxMultiSetInput,
    ),
  );
}

/**
 * Settles once the batches an earlier run stored and never applied are back at
 * the front of the queue.
 */
const restored = new Promise<void>(resolve => {
  const connection = Onyx.connectWithoutView({
    key: ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES,
    waitForCollectionCallback: true,
    callback: stored => {
      Onyx.disconnect(connection);
      const getID = (key: string) =>
        Number(key.slice(ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES.length));
      const found = Object.entries(stored ?? {}).sort(
        ([a], [b]) => getID(a) - getID(b),
      );
      // A `clear` since the launch means these are a signed-out user's.
      if (found.length > 0 && clearCount === 0) {
        Log.info(
          `[QueuedOnyxUpdates] Restored ${found.length} batches an earlier run did not apply`,
        );
        queuedOnyxUpdates = found
          .flatMap(([, updates]) => updates ?? [])
          .filter(update => !PER_LAUNCH_KEYS.has(update.key))
          .concat(queuedOnyxUpdates);
        queuedCopies = found
          .map(([key]): StoredCopy => ({
            key: key as StoredCopy['key'],
            written: Promise.resolve(),
          }))
          .concat(queuedCopies);
      }
      resolve();
    },
  });
});

/**
 * What goes around a response's updates in storage, for a record that vouches
 * for data and so must never be stored ahead of it (`SessionHistory`, "The
 * order things are stored in").
 */
type StorageOrder = {
  /** A write already started that has to be stored before the queue is applied */
  storedFirst?: Promise<unknown>;

  /**
   * Called once the queue has been applied and stored. Whatever it returns is
   * stored then.
   */
  storedAfter?: () => OnyxUpdate[];
};

/**
 * @param updates Onyx updates to queue for later
 * @param order what has to be stored before them, and what only after
 * @returns settles once the updates are in storage. The write they answer has
 * to stay in the persisted request queue until then.
 */
function queueOnyxUpdates(
  updates: OnyxUpdate[],
  {storedFirst, storedAfter}: StorageOrder = {},
): Promise<void> {
  if (storedFirst) {
    // One that failed is not waited for: there is nothing more to wait for.
    const settled: Promise<unknown> = storedFirst
      .catch(() => undefined)
      .then(() => {
        unsettledStoredFirst = unsettledStoredFirst.filter(
          promise => promise !== settled,
        );
      });
    unsettledStoredFirst.push(settled);
  }
  if (storedAfter) {
    queuedStoredAfter.push(storedAfter);
  }
  const first = Promise.all(unsettledStoredFirst);
  if (updates.length === 0) {
    return first.then(() => undefined);
  }
  queuedOnyxUpdates = queuedOnyxUpdates.concat(updates);
  // Nor before the earlier run's batches are read back: Onyx tells the reader of
  // a member written meanwhile, and of that one only, so they would be missed.
  const copy = storeCopy(updates, Promise.all([restored, first]));
  queuedCopies.push(copy);
  return copy.written.then(() => undefined);
}

function applyQueue(): Promise<void> {
  // Hand the queue off before applying it. `Onyx.update` resolves only once
  // its subscriber batch has flushed (a macrotask later); clearing after that
  // left a window in which a second drain (a write pushed and answered in the
  // meantime) applied these same updates again, and anything queued during
  // the window was wiped by the late clear.
  const updates = queuedOnyxUpdates;
  const copies = queuedCopies;
  const storedAfter = queuedStoredAfter;
  queuedOnyxUpdates = [];
  queuedCopies = [];
  queuedStoredAfter = [];

  // The copies go once the updates are applied. Also when that fails: what
  // could not be applied now would fail again at every launch.
  const apply = async () => {
    try {
      await Onyx.update(withChangesInReplacedObjects(updates));
    } finally {
      dropCopies(copies);
    }
  };

  // Applied at once, as ever, unless something has to reach storage first and
  // has not yet, or an earlier flush is still waiting for that.
  const waitFor = applyGate
    ? [...unsettledStoredFirst, applyGate]
    : unsettledStoredFirst;
  let applied: Promise<void>;
  if (waitFor.length === 0) {
    applied = apply();
  } else {
    const gate = Promise.all(waitFor);
    applyGate = gate;
    heldBackUpdates.push(updates);
    const clearsBefore = clearCount;
    applied = gate.then(() => {
      if (applyGate === gate) {
        applyGate = undefined;
      }
      heldBackUpdates = heldBackUpdates.filter(batch => batch !== updates);
      if (clearsBefore !== clearCount) {
        dropCopies(copies);
        return undefined;
      }
      return apply();
    });
  }
  if (storedAfter.length === 0) {
    return applied;
  }
  return applied.then(() => {
    const proven = storedAfter.flatMap(getUpdates => getUpdates());
    return proven.length > 0 ? Onyx.update(proven) : undefined;
  });
}

/** Applies the queued updates, then stores what they prove. */
function flushQueue(): Promise<void> {
  const flushed = applyQueue();
  const earlier = flushing;
  const settled: Promise<void> = Promise.all([earlier, flushed])
    // Failed or not, it is no longer under way.
    .catch(() => undefined)
    .then(() => {
      if (flushing === settled) {
        flushing = undefined;
      }
    });
  flushing = settled;
  return flushed;
}

/**
 * Drops everything that waits to be applied, its copies included. For sign-out:
 * it is the signed-out user's data.
 */
function clear(): void {
  clearCount += 1;
  dropCopies(queuedCopies);
  queuedOnyxUpdates = [];
  queuedCopies = [];
  queuedStoredAfter = [];
  heldBackUpdates = [];
}

/**
 * Settles once the queue has stored everything it has been flushing, what
 * that proves included (`storedAfter`). At once when no flush is under way.
 * Never rejects.
 */
function whenFlushed(): Promise<void> {
  return flushing ?? Promise.resolve();
}

function isEmpty() {
  return queuedOnyxUpdates.length === 0 && queuedStoredAfter.length === 0;
}

/**
 * Whether answers of writes still wait to be applied: in the queue, or out of
 * it and waiting for a write that has to be stored first. Data applied while
 * they wait gets their older data on top of it.
 */
function hasUnappliedUpdates(): boolean {
  return queuedOnyxUpdates.length > 0 || heldBackUpdates.length > 0;
}

/**
 * Whether any update still waiting to be applied matches `predicate`. A write
 * whose answer has arrived has left the request queue, but its success data
 * waits here until the queue drains, so this is how a caller tells that a
 * write's effects are not applied yet. That includes updates a flush has taken
 * and holds back until something else is stored.
 */
function hasQueuedUpdate(predicate: (update: OnyxUpdate) => boolean): boolean {
  return (
    queuedOnyxUpdates.some(predicate) ||
    heldBackUpdates.some(batch => batch.some(predicate))
  );
}

export {
  queueOnyxUpdates,
  flushQueue,
  isEmpty,
  hasQueuedUpdate,
  hasUnappliedUpdates,
  whenFlushed,
  clear,
  restored,
};
