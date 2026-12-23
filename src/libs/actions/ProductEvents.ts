import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {WaitingProductEvents} from '@src/types/onyx';

/**
 * Keep the product events that haven't reached the server for the next run of
 * the app, or drop the ones kept before. For `libs/ProductEvents`, which decides
 * when a write is worth it.
 */
function storeWaitingEvents(events: WaitingProductEvents | null) {
  Onyx.set(ONYXKEYS.WAITING_PRODUCT_EVENTS, events).catch(() => {
    // They're still in memory, and losing them costs a count, not somebody's data.
  });
}

// eslint-disable-next-line import/prefer-default-export
export {storeWaitingEvents};
