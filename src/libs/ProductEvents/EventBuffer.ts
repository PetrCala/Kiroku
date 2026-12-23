/**
 * Where product events wait for the server (docs/experiments.md §3.2).
 *
 * An event costs its caller a push to an array. Everything else happens later
 * and in batches: a request 10 seconds after the first one waiting, at 25 new
 * ones, and when the app goes to the background; a write to storage only when
 * the app goes to the background or a request didn't get through.
 *
 * Events belong to one account. When the account changes, or the person switches
 * the setting off, the ones waiting are thrown away, on the device too.
 */
import type {AppStateStatus} from 'react-native';
import {AppState} from 'react-native';
import Onyx from 'react-native-onyx';
import Str from '@libs/common/str';
import * as FeatureFlags from '@libs/FeatureFlags';
import type {SignedInAccount} from '@libs/FeatureFlags';
import {storeWaitingEvents} from '@userActions/ProductEvents';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {WaitingProductEvent} from '@src/types/onyx/WaitingProductEvents';
import {toEventProps} from './events';
import type {EventName, EventProps} from './events';
import quietly from './quietly';
import sendEvents from './sendEvents';

const FLUSH_DELAY_MS = 10 * 1000;

/** How many new events send a batch without waiting for the delay. */
const FLUSH_COUNT = 25;

/** The most events the server takes in one request. */
const BATCH_SIZE = 50;

/** The most events that wait. Beyond it the oldest make room. */
const MAX_WAITING = 200;

const EVENT_ID_PATTERN = /^[A-Za-z0-9-]{8,40}$/;

let isInitialized = false;

// Whether the person lets the app collect this. `undefined` until their
// preferences are here, from storage or from the server.
let hasConsent: boolean | undefined;

let accountID: SignedInAccount;

/** Oldest first. The events in it are never changed, only added and removed. */
let waiting: WaitingProductEvent[] = [];

// Events added since the last attempt to send. Counting only these keeps a full
// buffer on an offline phone from trying again on every single event.
let newCount = 0;

let flushTimer: ReturnType<typeof setTimeout> | undefined;

/** The attempt under way, for the account it was started for. */
let currentAttempt: AbortController | undefined;

// The copy on the device: `undefined` until it has been read, then what an
// earlier run left there, until this run knows whose events it may take over.
let leftover: unknown;
let isLeftoverRead = false;
let hasStoredCopy = false;

/** Whether `waiting` has changed since it was last stored. */
let isStoredCopyStale = false;

let isInBackground = false;

/**
 * Whether events are collected for the account now. `unknown` is the first
 * moment of a run, before Firebase, the config and the preferences have
 * answered: events are held in memory until they have, and then kept or thrown
 * away. Without that, no run could ever count its own start.
 */
function getStatus(): 'on' | 'off' | 'unknown' {
  const account = FeatureFlags.getAccountID();
  const hasConfig = FeatureFlags.hasConfig();
  const isFlagOn = FeatureFlags.isEnabled('PRODUCT_EVENTS');
  if (account === null || hasConsent === false || (hasConfig && !isFlagOn)) {
    return 'off';
  }
  return account && hasConsent && hasConfig ? 'on' : 'unknown';
}

/** Whether counting is known to be off, so that a caller can save itself the work. */
function isOff(): boolean {
  return !isInitialized || getStatus() === 'off';
}

function stopTimer() {
  clearTimeout(flushTimer);
  flushTimer = undefined;
}

function setWaiting(events: WaitingProductEvent[]) {
  waiting = events.slice(-MAX_WAITING);
  isStoredCopyStale = true;
}

/** Write what's waiting to the device, if that isn't what it holds already. */
function store() {
  const account = FeatureFlags.getAccountID();
  if (!isStoredCopyStale || !account || getStatus() !== 'on') {
    return;
  }
  isStoredCopyStale = false;
  if (waiting.length === 0 && !hasStoredCopy) {
    return;
  }
  hasStoredCopy = waiting.length > 0;
  // A copy of the list: Onyx keeps the object it's given and skips a write that
  // equals it, so it mustn't hold the one that is still being added to.
  storeWaitingEvents(
    hasStoredCopy ? {accountID: account, events: [...waiting]} : null,
  );
}

/** Throw away everything waiting, on the device too, and stop what's being sent. */
function discard() {
  stopTimer();
  currentAttempt?.abort();
  currentAttempt = undefined;
  waiting = [];
  newCount = 0;
  isStoredCopyStale = false;
  if (hasStoredCopy || leftover) {
    leftover = undefined;
    hasStoredCopy = false;
    storeWaitingEvents(null);
  }
}

/** An event out of storage, or `undefined` when it isn't one that may be sent. */
function toStoredEvent(value: unknown): WaitingProductEvent | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const {id, name, at, props} = value as Record<string, unknown>;
  const safeProps = toEventProps(name, props);
  if (
    !safeProps ||
    typeof id !== 'string' ||
    !EVENT_ID_PATTERN.test(id) ||
    !Number.isSafeInteger(at)
  ) {
    return undefined;
  }
  return {id, name: String(name), at: Number(at), props: safeProps};
}

/** Take over what an earlier run of the app couldn't send, if it's this account's. */
function takeOverLeftover() {
  if (!leftover) {
    return;
  }
  const {accountID: owner, events} = leftover as Record<string, unknown>;
  leftover = undefined;
  if (owner !== FeatureFlags.getAccountID() || !Array.isArray(events)) {
    storeWaitingEvents(null);
    return;
  }
  hasStoredCopy = true;
  setWaiting([
    ...events
      .map(toStoredEvent)
      .filter((event): event is WaitingProductEvent => !!event),
    ...waiting,
  ]);
}

/**
 * Send what's waiting, batch after batch, until it's all gone or a batch
 * doesn't get through. What's left then waits for the next event or for the
 * next time the app comes to the front.
 */
async function flush(): Promise<void> {
  stopTimer();
  const account = FeatureFlags.getAccountID();
  if (currentAttempt || !account || getStatus() !== 'on') {
    return;
  }
  const attempt = new AbortController();
  currentAttempt = attempt;
  newCount = 0;
  let isThrough = true;
  while (isThrough && waiting.length > 0) {
    const batch = waiting.slice(0, BATCH_SIZE);
    // One batch at a time: they share the server's limit and the order.
    // eslint-disable-next-line no-await-in-loop
    isThrough = await sendEvents(batch, account, attempt);
    if (currentAttempt !== attempt) {
      // Thrown away in the meantime. What's waiting now isn't this account's.
      return;
    }
    if (isThrough) {
      const sent = new Set(batch.map(({id}) => id));
      setWaiting(waiting.filter(({id}) => !sent.has(id)));
    }
  }
  currentAttempt = undefined;
  store();
}

function flushQuietly() {
  quietly(() => {
    flush().catch(() => {
      currentAttempt = undefined;
    });
  });
}

/** See to it that what's waiting leaves, now or when the delay is up. */
function scheduleFlush() {
  if (waiting.length === 0 || getStatus() !== 'on') {
    return;
  }
  if (newCount >= FLUSH_COUNT) {
    flushQuietly();
    return;
  }
  flushTimer ??= setTimeout(flushQuietly, FLUSH_DELAY_MS);
}

/** Go by the account, the config and the preferences as they are now. */
function update() {
  const account = FeatureFlags.getAccountID();
  if (account !== accountID) {
    // The first account of a run is the one the stored preferences are about.
    // Past that they may still be the last account's, so the answer is open
    // until this one's own arrive.
    if (accountID !== undefined || account === null) {
      hasConsent = undefined;
      discard();
    }
    accountID = account;
  }
  const status = getStatus();
  if (status === 'off') {
    discard();
    return;
  }
  if (status === 'on') {
    takeOverLeftover();
    scheduleFlush();
  }
}

function handleAppStateChange(state: AppStateStatus) {
  if (state === CONST.APP_STATE.BACKGROUND) {
    isInBackground = true;
    // Stored before anything is sent: the app may not get to see the answer.
    store();
    flushQuietly();
    return;
  }
  if (state === CONST.APP_STATE.ACTIVE && isInBackground) {
    isInBackground = false;
    flushQuietly();
  }
}

/**
 * Record that something happened. Does nothing unless `PRODUCT_EVENTS` is on,
 * the person has switched the setting on, and somebody is signed in. Never
 * throws, and never makes the caller wait.
 */
function log<TName extends EventName>(name: TName, props: EventProps<TName>) {
  quietly(() => {
    if (isOff()) {
      return;
    }
    const safeProps = toEventProps(name, props);
    if (!safeProps) {
      return;
    }
    setWaiting([
      ...waiting,
      {id: Str.guid(), name, at: Date.now(), props: safeProps},
    ]);
    newCount++;
    scheduleFlush();
  });
}

/**
 * Start listening to what decides whether events are collected. `src/setup`
 * calls it once, and `log` does nothing before.
 */
function init() {
  if (isInitialized) {
    return;
  }
  isInitialized = true;
  quietly(() => {
    FeatureFlags.subscribe(() => quietly(update));
    Onyx.connectWithoutView({
      key: ONYXKEYS.PREFERENCES,
      callback: preferences =>
        quietly(() => {
          hasConsent = preferences
            ? preferences.usage_data_enabled === true
            : undefined;
          update();
        }),
    });
    Onyx.connectWithoutView({
      key: ONYXKEYS.WAITING_PRODUCT_EVENTS,
      callback: value =>
        quietly(() => {
          // Only the first answer comes from an earlier run. The rest are this
          // run's own writes, or another tab's.
          if (isLeftoverRead) {
            return;
          }
          isLeftoverRead = true;
          leftover = value;
          update();
        }),
    });
    AppState.addEventListener('change', state =>
      quietly(() => handleAppStateChange(state)),
    );
    update();
  });
}

export {init, isOff, log};
