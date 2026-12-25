import Onyx from 'react-native-onyx';
import {isLabAvailable} from '@libs/Plus/lab';
import {
  getDismissedUpdate,
  getOpenedUpdate,
  getShownUpdate,
} from '@libs/Plus/nudges';
import type {
  PlusAdId,
  PlusFeature,
  PlusNudgeLevel,
  PlusSurface,
  PlusTreatment,
} from '@libs/Plus/plan';
import type {ResolvedPlan} from '@libs/Plus/resolvePlan';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusLab as PlusLabState, PlusNudges} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {PlusLabIdentity, PlusLabStore} from '@src/types/onyx/PlusLab';

/**
 * Kiroku Plus: what is written on this device (docs/premium.md). The rules are
 * in `@libs/Plus`, buying is in `@userActions/Subscriptions`. This file owns
 * the writes to `PLUS_NUDGES` and `PLUS_LAB`, and what the ads on Home have to
 * know about each other for as long as the app runs.
 */

/**
 * Whether the summary of a finished session closed since Home last had focus.
 * In memory, for the reason `TipJarPrompt` gives: it's a pause in this app run,
 * not a fact to remember.
 */
let isMomentArmed = false;

/** A finished session's summary is closing: Home's next focus may open a page. */
function armMoment(): void {
  isMomentArmed = true;
}

/** Whether one is waiting. The card on Home lets the page go first. */
function isMomentWaiting(): boolean {
  return isMomentArmed;
}

/**
 * Home has focus again. Says whether a moment was waiting, and spends it either
 * way, so a "no" now can't become a page on some later, unrelated return.
 */
function consumeMoment(): boolean {
  const wasArmed = isMomentArmed;
  isMomentArmed = false;
  return wasArmed;
}

/** Whether the page over Home is up. The card on Home waits for it. */
let isFullScreenUp = false;
const fullScreenListeners = new Set<() => void>();

function setFullScreenUp(isUp: boolean): void {
  if (isUp === isFullScreenUp) {
    return;
  }
  isFullScreenUp = isUp;
  fullScreenListeners.forEach(listener => listener());
}

/** `useSyncExternalStore` subscription and snapshot for `useNudge`. */
function subscribeToFullScreen(listener: () => void): () => void {
  fullScreenListeners.add(listener);
  return () => {
    fullScreenListeners.delete(listener);
  };
}

function getIsFullScreenUp(): boolean {
  return isFullScreenUp;
}

/** The plan is on for the first time on this device: its quiet week starts. */
function recordFirstUse(now: Timestamp): void {
  Onyx.merge(ONYXKEYS.PLUS_NUDGES, {firstUsedAt: now});
}

/**
 * An ad came up. The caller passes the history it decided from, so that the
 * same card isn't counted twice.
 */
function recordShown(
  surface: PlusSurface,
  ad: PlusAdId,
  {
    history,
    now,
    plan,
  }: {
    history: PlusNudges | undefined;
    now: Timestamp;
    plan: ResolvedPlan;
  },
): void {
  const update = getShownUpdate(history, surface, ad, now, plan);
  if (update) {
    Onyx.merge(ONYXKEYS.PLUS_NUDGES, update);
  }
}

/** An ad was closed without a look. */
function recordDismissed(
  surface: PlusSurface,
  history: PlusNudges | undefined,
  now: Timestamp,
): void {
  Onyx.merge(ONYXKEYS.PLUS_NUDGES, getDismissedUpdate(history, surface, now));
}

/** An ad was opened. */
function recordOpened(surface: PlusSurface, now: Timestamp): void {
  Onyx.merge(ONYXKEYS.PLUS_NUDGES, getOpenedUpdate(surface, now));
}

/** Every write of the lab goes through here, and none in a build without it. */
function mergeLab(change: {
  [K in keyof PlusLabState]?: PlusLabState[K] | null;
}): void {
  if (!isLabAvailable()) {
    return;
  }
  // A `null` takes the field away, which means "as it really is".
  Onyx.merge(ONYXKEYS.PLUS_LAB, change);
}

/** The real store writes it again at the next launch, or when it has news. */
function forgetStoreState(): void {
  if (isLabAvailable()) {
    Onyx.set(ONYXKEYS.PLUS_STORE_STATE, null);
  }
}

/**
 * The Plus lab (docs/premium.md, 9.3): what a tester can pretend. `null` always
 * goes back to how it really is. Every one is a no-op in production.
 */
const PlusLab = {
  /** The plan on or off, whatever the flag says. */
  setPlan: (plan: 'on' | 'off' | null) => mergeLab({plan}),

  /** Who I am. */
  setIdentity: (identity: PlusLabIdentity | null) => mergeLab({identity}),

  /** Which of the two balances. */
  setBalance: (balance: 'A' | 'B' | null) => mergeLab({balance}),

  /** How loud the ads are. */
  setLevel: (level: PlusNudgeLevel | null) => mergeLab({level}),

  /** What becomes of one feature. One the table doesn't allow does nothing. */
  setTreatment: (feature: PlusFeature, treatment: PlusTreatment | null) => {
    if (!isLabAvailable()) {
      return;
    }
    Onyx.merge(ONYXKEYS.PLUS_LAB, {treatments: {[feature]: treatment}});
  },

  /** How many days later it's supposed to be. */
  setDayOffset: (dayOffset: number | null) => mergeLab({dayOffset}),

  /**
   * The pretend store: on or off, its price, its free days, how it ends. What
   * was bought there goes when it's switched off.
   */
  setStore: (store: PlusLabStore) => {
    mergeLab({store});
    if (store.isOn === false) {
      forgetStoreState();
    }
  },

  /** Show this ad now, whatever the rules say. It comes up on Home. */
  showNudge: (surface: PlusSurface, ad: PlusAdId) =>
    mergeLab({nudge: {surface, ad, askedAt: Date.now()}}),

  /** The ad asked for was closed or opened. `useNudge` calls it. */
  clearNudge: () => mergeLab({nudge: null}),

  /** Forget every ad that came up, and the quiet first week with it. */
  resetNudges: () => {
    if (!isLabAvailable()) {
      return;
    }
    Onyx.set(ONYXKEYS.PLUS_NUDGES, null);
  },

  /** Everything as it really is. */
  reset: () => {
    if (!isLabAvailable()) {
      return;
    }
    Onyx.set(ONYXKEYS.PLUS_LAB, null);
    forgetStoreState();
  },
};

export {
  armMoment,
  consumeMoment,
  getIsFullScreenUp,
  isMomentWaiting,
  PlusLab,
  recordDismissed,
  recordFirstUse,
  recordOpened,
  recordShown,
  setFullScreenUp,
  subscribeToFullScreen,
};
