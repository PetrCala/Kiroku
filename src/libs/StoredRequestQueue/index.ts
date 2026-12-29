import type {StoredRequestQueue} from './types';

/** A phone runs one copy of the app, so what it holds is the whole queue. */
const storedRequestQueue: StoredRequestQueue = {
  storeChange: (_, storeWhole) => storeWhole(),
  withPendingChanges: stored => stored,
};

export default storedRequestQueue;
