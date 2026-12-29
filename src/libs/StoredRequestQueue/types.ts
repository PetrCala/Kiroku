import type {Request} from '@src/types/onyx';

/**
 * A change to the queue of unsent requests: one added, answered or replaced.
 * It can be applied to a queue that has it already, and leaves that one as it
 * is.
 */
type QueueChange = (queue: Request[]) => Request[];

type StoredRequestQueue = {
  /**
   * Store a change to the queue. `storeWhole` writes the queue as this app
   * holds it over the stored one, which is right as long as there is one app.
   */
  storeChange: (
    change: QueueChange,
    storeWhole: () => Promise<void>,
  ) => Promise<void>;

  /** The queue as read from storage, with the changes still on their way there. */
  withPendingChanges: (stored: Request[]) => Request[];
};

export type {QueueChange, StoredRequestQueue};
