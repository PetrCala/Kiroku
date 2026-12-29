/**
 * Every tab counts as the leader, so each one sends from the queue of unsent requests they share.
 * A request may go out from two tabs, with the same idempotency key. The server applies a session write
 * once and answers the second one from its record. Its other routes handle both.
 * With one leading tab, a drink logged in another would wait for it, and a browser can freeze or slow
 * down a tab in the background. `StoredRequestQueue` keeps the tabs from losing each other's requests.
 */
import type {Init, IsClientTheLeader, IsReady} from './types';

const init: Init = () => {};

const isClientTheLeader: IsClientTheLeader = () => true;

const isReady: IsReady = () => Promise.resolve();

export {init, isClientTheLeader, isReady};
