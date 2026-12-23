/**
 * Where product events wait for the server (docs/experiments.md §3.2).
 *
 * An event costs its caller a push to an array. Everything else happens later
 * and in batches: a request 10 seconds after the first one waiting, at 25 new
 * ones, and when the app goes to the background; a write to storage only when
 * the app goes to the background or a request didn't get through, and never on
 * web (see `canStoreEvents`).
 *
 * Events belong to one account and to one stretch of having its consent. When
 * the account changes, or the person switches the setting off, the ones waiting
 * are thrown away, on the device too, and nothing from before is ever sent.
 */
import type {AppStateStatus} from 'react-native';
import {AppState} from 'react-native';
import Onyx from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import Str from '@libs/common/str';
import * as FeatureFlags from '@libs/FeatureFlags';
import type {SignedInAccount} from '@libs/FeatureFlags';
import * as PersistedRequests from '@userActions/PersistedRequests';
import {storeWaitingEvents} from '@userActions/ProductEvents';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {WaitingProductEvent} from '@src/types/onyx/WaitingProductEvents';
import canStoreEvents from './canStoreEvents';
import {toEventProps} from './events';
import type {EventName, EventProps} from './events';
import quietly from './quietly';
import sendEvents from './sendEvents';

const FLUSH_DELAY_MS = 10 * 1000;

/** How many new events send a batch without waiting for the delay. */
const FLUSH_COUNT = 25;

/** The most events the server takes in one request. */
const BATCH_SIZE = 50;

/** The most events that wait. Beyond it some make room (see `makeRoom`). */
const MAX_WAITING = 200;

const EVENT_ID_PATTERN = /^[A-Za-z0-9-]{8,40}$/;

let isInitialized = false;

// Whether the person lets the app collect this. `undefined` only until the
// preferences on the device have been read, at the start of a run. After that,
// not having a yes is a no: one that comes later, from the switch or from the
// server, counts from when it came.
let hasConsent: boolean | undefined;

let accountID: SignedInAccount;

/** Oldest first. The events in it are never changed, only added and removed. */
let waiting: WaitingProductEvent[] = [];

// Events added since the last attempt to send. Counting only these keeps a full
// buffer on an offline phone from trying again on every single event.
let newCount = 0;

/** Goes up whenever the events waiting are thrown away. See `getPeriod`. */
let period = 0;

/** What has been counted and may be counted only once in a run. */
const counted = new Set<string>();

// Which of those are in events that no request has gone out with, by event id.
// When such an event is thrown away it was never counted, and may be again.
const countedButNotCarried = new Map<string, string>();

/** Who wants to know when events start or stop being collected. */
const listeners = new Set<() => void>();

// Whether something had to stay because the person's answer to the setting is
// still on its way to the server.
let isHeldBack = false;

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
 * moment of a run, before Firebase, the config and the stored preferences have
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

/** Whether events are being collected, known for sure. */
function isOn(): boolean {
  return isInitialized && getStatus() === 'on';
}

/**
 * The stretch of time events are collected in now: another one starts whenever
 * the ones waiting are thrown away. Something that takes a while, like logging a
 * session, may only be counted if it began and ended in the same one. Otherwise
 * its length would tell about a time the person hadn't agreed to.
 */
function getPeriod(): number {
  return period;
}

/** Be told whenever `isOn` may have changed. Returns how to stop. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the server has yet to hear what the person last set. */
function isAnswerOnItsWay(): boolean {
  return PersistedRequests.getUnanswered().some(
    ({command, data}) =>
      command === WRITE_COMMANDS.UPDATE_PREFERENCES &&
      data?.usage_data_enabled !== undefined,
  );
}

/**
 * Whether what's waiting may leave now. Not ahead of the yes itself: the server
 * goes by the answer it has, and takes events without a yes only to throw them
 * away.
 */
function canSend(): boolean {
  if (getStatus() !== 'on') {
    return false;
  }
  isHeldBack = isAnswerOnItsWay();
  return !isHeldBack;
}

function stopTimer() {
  clearTimeout(flushTimer);
  flushTimer = undefined;
}

/**
 * As many events as may wait. The oldest go first, but an exposure only when
 * there's nothing else: it's the one event of its kind in a run, and an
 * experiment can't be read without it.
 */
function makeRoom(events: WaitingProductEvent[]): WaitingProductEvent[] {
  let excess = events.length - MAX_WAITING;
  if (excess <= 0) {
    return events;
  }
  return events
    .filter(({name}) => {
      const isDropped = excess > 0 && name !== 'experiment_exposed';
      excess -= isDropped ? 1 : 0;
      return !isDropped;
    })
    .slice(-MAX_WAITING);
}

function setWaiting(events: WaitingProductEvent[]) {
  waiting = makeRoom(events);
  isStoredCopyStale = true;
}

/** Write what's waiting to the device, if that isn't what it holds already. */
function store() {
  const account = FeatureFlags.getAccountID();
  if (
    !canStoreEvents ||
    !isStoredCopyStale ||
    !account ||
    getStatus() !== 'on'
  ) {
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
  period++;
  countedButNotCarried.forEach(key => counted.delete(key));
  countedButNotCarried.clear();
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
  if (currentAttempt || !account || !canSend()) {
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
    isThrough = await sendEvents(batch, account, attempt, () =>
      batch.forEach(({id}) => countedButNotCarried.delete(id)),
    );
    if (currentAttempt !== attempt) {
      // Thrown away in the meantime. What's waiting now came after that, and may
      // already be on its way in an attempt of its own.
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
  if (waiting.length === 0 || !canSend()) {
    return;
  }
  if (newCount >= FLUSH_COUNT) {
    flushQuietly();
    return;
  }
  flushTimer ??= setTimeout(flushQuietly, FLUSH_DELAY_MS);
}

/**
 * Send what was held back, once the server has answered the write it waited
 * for. After the usual delay and never at once: when the server refused the
 * yes, it's taken back a moment later than the write leaves the queue.
 */
function releaseHeldBack() {
  if (!isHeldBack || !canSend() || waiting.length === 0) {
    return;
  }
  flushTimer ??= setTimeout(flushQuietly, FLUSH_DELAY_MS);
}

/** Go by the account, the config and the preferences as they are now. */
function followStatus() {
  const account = FeatureFlags.getAccountID();
  if (account !== accountID) {
    // The first account of a run is the one the stored preferences are about.
    // Past that they may still be the last account's, so there's no yes until
    // this one's own arrive.
    if (accountID !== undefined || account === null) {
      hasConsent = false;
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

function update() {
  followStatus();
  listeners.forEach(listener => listener());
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

/** Take an event in. Returns its id, or `undefined` when it isn't one to send. */
function add(name: EventName, props: unknown): string | undefined {
  const safeProps = toEventProps(name, props);
  if (!safeProps) {
    return undefined;
  }
  const id = Str.guid();
  setWaiting([...waiting, {id, name, at: Date.now(), props: safeProps}]);
  newCount++;
  return id;
}

/**
 * Record that something happened. Does nothing unless `PRODUCT_EVENTS` is on,
 * the person has switched the setting on, and somebody is signed in. Never
 * throws, and never makes the caller wait.
 */
function log<TName extends EventName>(name: TName, props: EventProps<TName>) {
  quietly(() => {
    if (!isOff() && add(name, props)) {
      scheduleFlush();
    }
  });
}

/**
 * `log` for what may be counted only once in a run of the app, `key` saying what
 * that is. One that's thrown away before it was sent doesn't use that up.
 */
function logOnce<TName extends EventName>(
  key: string,
  name: TName,
  props: EventProps<TName>,
) {
  quietly(() => {
    if (isOff() || counted.has(key)) {
      return;
    }
    const id = add(name, props);
    if (!id) {
      return;
    }
    counted.add(key);
    countedButNotCarried.set(id, key);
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
          hasConsent = preferences?.usage_data_enabled === true;
          update();
        }),
    });
    if (canStoreEvents) {
      Onyx.connectWithoutView({
        key: ONYXKEYS.WAITING_PRODUCT_EVENTS,
        callback: value =>
          quietly(() => {
            // Only the first answer comes from an earlier run. The rest are this
            // run's own writes.
            if (isLeftoverRead) {
              return;
            }
            isLeftoverRead = true;
            leftover = value;
            update();
          }),
      });
    }
    PersistedRequests.subscribe(() => quietly(releaseHeldBack));
    AppState.addEventListener('change', state =>
      quietly(() => handleAppStateChange(state)),
    );
    update();
  });
}

export {getPeriod, init, isOff, isOn, log, logOnce, subscribe};
