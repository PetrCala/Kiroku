/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test drives the queue that applies write-request Onyx data; it is not app code */

/**
 * The SequentialQueue parks every write request's response/success data in
 * `QueuedOnyxUpdates` and applies the batch once the persisted queue drains.
 * `Onyx.update` resolves only after its subscriber batch has flushed, so the
 * queue must be handed off synchronously: a second drain inside that window
 * (a write pushed and answered meanwhile, instant against a mocked server)
 * used to apply the same updates twice, and anything queued during the
 * window was wiped by the late clear.
 */
import type {OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';
import ONYXKEYS from '@src/ONYXKEYS';
import followNativeStorage from '../utils/nativeStorage';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const FIRST: OnyxUpdate = {
  onyxMethod: Onyx.METHOD.MERGE,
  key: ONYXKEYS.NETWORK,
  value: {isOffline: true},
};
const SECOND: OnyxUpdate = {
  onyxMethod: Onyx.METHOD.MERGE,
  key: ONYXKEYS.NETWORK,
  value: {isOffline: false},
};

describe('QueuedOnyxUpdates', () => {
  beforeAll(() => {
    Onyx.init({keys: ONYXKEYS});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('applies each queued update exactly once when a second flush runs before the first apply resolves', async () => {
    let resolveFirstApply: () => void = () => {};
    const updateSpy = jest.spyOn(Onyx, 'update').mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveFirstApply = resolve;
        }),
    );

    QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);
    const firstFlush = QueuedOnyxUpdates.flushQueue();
    expect(QueuedOnyxUpdates.isEmpty()).toBe(true);

    // Queued and drained while the first apply is still resolving.
    QueuedOnyxUpdates.queueOnyxUpdates([SECOND]);
    expect(QueuedOnyxUpdates.isEmpty()).toBe(false);
    await QueuedOnyxUpdates.flushQueue();

    resolveFirstApply();
    await firstFlush;

    expect(updateSpy.mock.calls.map(([updates]) => updates)).toEqual([
      [FIRST],
      [SECOND],
    ]);
    expect(QueuedOnyxUpdates.isEmpty()).toBe(true);
  });

  describe('with something to store around the updates', () => {
    const PROOF: OnyxUpdate = {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
      value: {8: 7},
    };

    /** A write to storage the test settles by hand. */
    function pendingWrite() {
      let settle: () => void = () => {};
      const promise = new Promise<void>(resolve => {
        settle = resolve;
      });
      return {promise, settle};
    }

    /** Every batch handed to Onyx, in order. Each resolves at once. */
    function recordBatches(): OnyxUpdate[][] {
      const batches: OnyxUpdate[][] = [];
      jest.spyOn(Onyx, 'update').mockImplementation(updates => {
        batches.push(updates);
        return Promise.resolve();
      });
      return batches;
    }

    it('applies the updates at once when nothing has to be stored first', () => {
      const batches = recordBatches();
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);

      QueuedOnyxUpdates.flushQueue();

      expect(batches).toEqual([[FIRST]]);
    });

    it('holds them back until what has to be stored first is stored', async () => {
      const batches = recordBatches();
      const first = pendingWrite();
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {storedFirst: first.promise});

      const flushed = QueuedOnyxUpdates.flushQueue();
      await Promise.resolve();

      expect(batches).toEqual([]);
      // They have left the queue, and are not applied yet.
      expect(QueuedOnyxUpdates.isEmpty()).toBe(true);
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(true);

      first.settle();
      await flushed;

      expect(batches).toEqual([[FIRST]]);
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);
    });

    it('still reports the held-back updates as waiting', async () => {
      // A caller asking whether a write's effects are applied must not be told
      // they are while the updates sit between the queue and Onyx.
      recordBatches();
      const first = pendingWrite();
      const isFirst = (update: OnyxUpdate) => update === FIRST;
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {storedFirst: first.promise});

      const flushed = QueuedOnyxUpdates.flushQueue();
      await Promise.resolve();

      expect(QueuedOnyxUpdates.hasQueuedUpdate(isFirst)).toBe(true);

      first.settle();
      await flushed;

      expect(QueuedOnyxUpdates.hasQueuedUpdate(isFirst)).toBe(false);
    });

    it('applies them all the same when that write failed', async () => {
      const batches = recordBatches();
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {
        storedFirst: Promise.reject(new Error('storage')),
      });

      await QueuedOnyxUpdates.flushQueue();

      expect(batches).toEqual([[FIRST]]);
    });

    it('keeps a later flush behind one that is still held back', async () => {
      const batches = recordBatches();
      const first = pendingWrite();
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {storedFirst: first.promise});
      const firstFlush = QueuedOnyxUpdates.flushQueue();

      // Queued and flushed while the first batch waits. Nothing of its own
      // to wait for, and still it must not land first.
      QueuedOnyxUpdates.queueOnyxUpdates([SECOND]);
      const secondFlush = QueuedOnyxUpdates.flushQueue();
      await Promise.resolve();
      expect(batches).toEqual([]);

      first.settle();
      await Promise.all([firstFlush, secondFlush]);

      expect(batches).toEqual([[FIRST], [SECOND]]);
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);
    });

    it('stores what a later flush changes in an object the held-back one replaces', async () => {
      // Let go together, the two must not end up in one merge.
      const key = ONYXKEYS.USER_DATA_LIST;
      const friends = (value: Record<string, boolean | null> | null) =>
        ({
          onyxMethod: Onyx.METHOD.MERGE,
          key,
          value: {me: {friends: value}},
        }) as unknown as OnyxUpdate;
      await Onyx.update([friends({friendA: true})]);
      const getStored = followNativeStorage(key);
      const first = pendingWrite();
      QueuedOnyxUpdates.queueOnyxUpdates(
        [friends(null), friends({friendA: true, friendB: true})],
        {storedFirst: first.promise},
      );
      const firstFlush = QueuedOnyxUpdates.flushQueue();
      QueuedOnyxUpdates.queueOnyxUpdates([friends({friendA: null})]);
      const secondFlush = QueuedOnyxUpdates.flushQueue();

      first.settle();
      await Promise.all([firstFlush, secondFlush]);

      expect(getStored()).toEqual({me: {friends: {friendB: true}}});
    });

    // The first batch is handed to Onyx a few rounds of promise callbacks
    // after its write is stored. A flush in any of those rounds has no write
    // left to wait for, only the batch ahead of it.
    it.each([0, 1, 2, 3, 4, 5, 6, 7])(
      'keeps it behind when it comes %i rounds after that write was stored',
      async rounds => {
        const batches = recordBatches();
        const first = pendingWrite();
        QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {
          storedFirst: first.promise,
        });
        const firstFlush = QueuedOnyxUpdates.flushQueue();

        first.settle();
        await Array.from({length: rounds}).reduce<Promise<void>>(
          waited => waited.then(() => undefined),
          Promise.resolve(),
        );
        QueuedOnyxUpdates.queueOnyxUpdates([SECOND]);
        await Promise.all([firstFlush, QueuedOnyxUpdates.flushQueue()]);

        expect(batches).toEqual([[FIRST], [SECOND]]);
      },
    );

    it('stores what the updates prove only once they are stored themselves', async () => {
      const applied = pendingWrite();
      const batches: OnyxUpdate[][] = [];
      jest.spyOn(Onyx, 'update').mockImplementation(updates => {
        batches.push(updates);
        return batches.length === 1 ? applied.promise : Promise.resolve();
      });
      const storedAfter = jest.fn(() => [PROOF]);
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {storedAfter});

      const flushed = QueuedOnyxUpdates.flushQueue();
      await Promise.resolve();

      // Not asked before the data is stored: it judges the state of then.
      expect(storedAfter).not.toHaveBeenCalled();
      expect(batches).toEqual([[FIRST]]);

      applied.settle();
      await flushed;

      expect(storedAfter).toHaveBeenCalledTimes(1);
      expect(batches).toEqual([[FIRST], [PROOF]]);
    });

    it('asks every answer of a flush, in the order they were queued, and stores nothing when none has a claim', async () => {
      const batches = recordBatches();
      const order: string[] = [];
      QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {
        storedAfter: () => {
          order.push('first');
          return [];
        },
      });
      QueuedOnyxUpdates.queueOnyxUpdates([SECOND], {
        storedAfter: () => {
          order.push('second');
          return [];
        },
      });

      await QueuedOnyxUpdates.flushQueue();

      expect(order).toEqual(['first', 'second']);
      expect(batches).toEqual([[FIRST, SECOND]]);
    });

    it('is not empty while an answer with nothing to apply still has something to prove', async () => {
      const batches = recordBatches();
      QueuedOnyxUpdates.queueOnyxUpdates([], {storedAfter: () => [PROOF]});

      expect(QueuedOnyxUpdates.isEmpty()).toBe(false);
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);

      await QueuedOnyxUpdates.flushQueue();

      expect(QueuedOnyxUpdates.isEmpty()).toBe(true);
      expect(batches).toEqual([[], [PROOF]]);
    });

    it('says updates wait while they are queued', async () => {
      recordBatches();
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);

      QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(true);

      await QueuedOnyxUpdates.flushQueue();
      expect(QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);
    });

    describe('and someone waiting for the flush to finish', () => {
      /** Whether `whenFlushed` settles with nothing else happening. */
      async function isFlushed(): Promise<boolean> {
        let settled = false;
        QueuedOnyxUpdates.whenFlushed().then(() => {
          settled = true;
        });
        // A macrotask, so every promise that can settle by now has.
        await new Promise<void>(resolve => {
          setTimeout(resolve, 0);
        });
        return settled;
      }

      /** Hands the test each write to Onyx, to settle or fail by hand. */
      function holdWrites() {
        const writes: Array<{
          updates: OnyxUpdate[];
          settle: () => void;
          fail: () => void;
        }> = [];
        jest.spyOn(Onyx, 'update').mockImplementation(
          updates =>
            new Promise<void>((resolve, reject) => {
              writes.push({
                updates,
                settle: resolve,
                fail: () => reject(new Error('storage')),
              });
            }),
        );
        return writes;
      }

      it('lets them through at once when no flush is under way', async () => {
        expect(await isFlushed()).toBe(true);
      });

      it('holds them until what the updates prove is stored too', async () => {
        const writes = holdWrites();
        QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {
          storedAfter: () => [PROOF],
        });

        const flushed = QueuedOnyxUpdates.flushQueue();
        expect(await isFlushed()).toBe(false);

        // The updates are stored. What they prove is on its way.
        writes.at(0)?.settle();
        expect(await isFlushed()).toBe(false);
        expect(writes.map(({updates}) => updates)).toEqual([[FIRST], [PROOF]]);

        writes.at(1)?.settle();
        await flushed;
        expect(await isFlushed()).toBe(true);
      });

      it('holds them for every flush under way, not only the last', async () => {
        const writes = holdWrites();
        QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);
        const first = QueuedOnyxUpdates.flushQueue();
        QueuedOnyxUpdates.queueOnyxUpdates([SECOND]);
        const second = QueuedOnyxUpdates.flushQueue();

        writes.at(1)?.settle();
        await second;
        expect(await isFlushed()).toBe(false);

        writes.at(0)?.settle();
        await first;
        expect(await isFlushed()).toBe(true);
      });

      it('lets them through when a flush fails, and has nothing under way after it', async () => {
        const writes = holdWrites();
        QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);
        const flushed = QueuedOnyxUpdates.flushQueue();
        expect(await isFlushed()).toBe(false);

        writes.at(0)?.fail();
        await expect(flushed).rejects.toThrow('storage');

        expect(await isFlushed()).toBe(true);
        expect(await isFlushed()).toBe(true);
      });
    });

    describe('and the copy of a batch in storage', () => {
      const COPY = expect.stringContaining(
        ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES,
      ) as string;

      it('is written only after what has to be stored first', async () => {
        const set = jest.spyOn(Onyx, 'set');
        const first = pendingWrite();

        const queued = QueuedOnyxUpdates.queueOnyxUpdates([FIRST], {
          storedFirst: first.promise,
        });
        await new Promise<void>(resolve => {
          setTimeout(resolve, 0);
        });
        expect(set).not.toHaveBeenCalled();

        first.settle();
        await queued;

        expect(set).toHaveBeenCalledWith(COPY, [FIRST]);
        await QueuedOnyxUpdates.flushQueue();
      });

      it('does not hold the write back when it cannot be written', async () => {
        jest
          .spyOn(Onyx, 'set')
          .mockImplementationOnce(() => Promise.reject(new Error('storage')));
        const batches = recordBatches();

        await QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);
        await QueuedOnyxUpdates.flushQueue();

        expect(batches).toEqual([[FIRST]]);
      });

      it('goes even when the batch cannot be applied', async () => {
        // Kept, it would fail the same way at every launch.
        const multiSet = jest.spyOn(Onyx, 'multiSet');
        jest
          .spyOn(Onyx, 'update')
          .mockImplementationOnce(() => Promise.reject(new Error('storage')));
        QueuedOnyxUpdates.queueOnyxUpdates([FIRST]);

        await expect(QueuedOnyxUpdates.flushQueue()).rejects.toThrow('storage');
        await new Promise<void>(resolve => {
          setTimeout(resolve, 0);
        });

        const removed = multiSet.mock.calls.flatMap(([data]) =>
          Object.entries(data),
        );
        expect(removed).toEqual([[COPY, null]]);
      });
    });
  });
});
