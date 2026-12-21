import type {OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';

// In this file we manage a queue of Onyx updates while the SequentialQueue is processing. There are functions to get the updates and clear the queue after saving the updates in Onyx.

let queuedOnyxUpdates: OnyxUpdate[] = [];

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
 */
function queueOnyxUpdates(
  updates: OnyxUpdate[],
  {storedFirst, storedAfter}: StorageOrder = {},
): Promise<void> {
  queuedOnyxUpdates = queuedOnyxUpdates.concat(updates);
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
  return Promise.resolve();
}

function applyQueue(): Promise<void> {
  // Hand the queue off before applying it. `Onyx.update` resolves only once
  // its subscriber batch has flushed (a macrotask later); clearing after that
  // left a window in which a second drain (a write pushed and answered in the
  // meantime) applied these same updates again, and anything queued during
  // the window was wiped by the late clear.
  const updates = queuedOnyxUpdates;
  const storedAfter = queuedStoredAfter;
  queuedOnyxUpdates = [];
  queuedStoredAfter = [];

  // Applied at once, as ever, unless something has to reach storage first and
  // has not yet, or an earlier flush is still waiting for that.
  const waitFor = applyGate
    ? [...unsettledStoredFirst, applyGate]
    : unsettledStoredFirst;
  let applied: Promise<void>;
  if (waitFor.length === 0) {
    applied = Onyx.update(updates);
  } else {
    const gate = Promise.all(waitFor);
    applyGate = gate;
    heldBackUpdates.push(updates);
    applied = gate.then(() => {
      if (applyGate === gate) {
        applyGate = undefined;
      }
      heldBackUpdates = heldBackUpdates.filter(batch => batch !== updates);
      return Onyx.update(updates);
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
};
