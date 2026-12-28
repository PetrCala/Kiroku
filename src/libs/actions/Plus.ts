import Onyx from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import {getActiveLab, isLabAvailable} from '@libs/Plus/lab';
import {
  getDismissedUpdate,
  getMomentUpdate,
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
import getPlusNow from '@libs/Plus/time';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusLab as PlusLabState, PlusNudges} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type {PlusLabIdentity, PlusLabStore} from '@src/types/onyx/PlusLab';

/**
 * Kiroku Plus: what is written on this device (docs/premium.md). The rules are
 * in `@libs/Plus`, buying is in `@userActions/Subscriptions`. This file owns
 * the writes to `PLUS_NUDGES` and `PLUS_LAB`, and whether the page over Home is
 * up. What the ads know of Home itself is in `@libs/Plus/homeLook`.
 */

/** What a tester pretends the date is, for the moment below. */
let labDayOffset: number | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.PLUS_LAB,
  callback: value => {
    labDayOffset = getActiveLab(value)?.dayOffset;
  },
});

/** For the moment as well: whether this session had one already. */
let nudges: OnyxEntry<PlusNudges>;
Onyx.connectWithoutView({
  key: ONYXKEYS.PLUS_NUDGES,
  callback: value => {
    nudges = value;
  },
});

/**
 * The server's record of who has Plus, read as the app starts and not when the
 * first component asks for it. The card on Home is there in the first frame or
 * not at all, and it needs to know that no "yes" is stored (`useKnownPlus`).
 */
Onyx.connectWithoutView({
  key: ONYXKEYS.USER_PRIVATE_DATA,
  callback: () => {},
});

/**
 * A finished session's summary closed: the page over Home may come up for it,
 * on some later return (`useNudge`). Written down, because the quiet hours after
 * a drink outlast most runs of the app. A new one takes the last one's place.
 * Nothing is written for an old session, nor for one looked at again.
 */
function armMoment(endedAt: Timestamp): void {
  const update = getMomentUpdate(
    nudges,
    // On a day a tester pretends it is, the session is as old as it really is.
    getPlusNow(labDayOffset, endedAt),
    getPlusNow(labDayOffset),
  );
  if (update) {
    Onyx.merge(ONYXKEYS.PLUS_NUDGES, update);
  }
}

/** The moment was used, or it's too late for it. */
function dropMoment(): void {
  Onyx.merge(ONYXKEYS.PLUS_NUDGES, {momentAt: null});
}

/**
 * The server and the store have both said whether this account has Plus. A "no"
 * is written down for the next time the app opens (`useKnownPlus`), and a "yes"
 * takes the last one away.
 */
function rememberAnswer(
  hasPlus: boolean,
  accountID: UserID,
  now: Timestamp,
): void {
  if (!hasPlus) {
    Onyx.merge(ONYXKEYS.PLUS_NUDGES, {withoutPlus: {accountID, at: now}});
    return;
  }
  if (nudges?.withoutPlus) {
    Onyx.merge(ONYXKEYS.PLUS_NUDGES, {withoutPlus: null});
  }
}

/** They signed out. The history of the ads stays, what's about them goes. */
function forgetPerson(): void {
  Onyx.merge(ONYXKEYS.PLUS_NUDGES, {momentAt: null, withoutPlus: null});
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
  dropMoment,
  forgetPerson,
  getIsFullScreenUp,
  PlusLab,
  recordDismissed,
  recordFirstUse,
  recordOpened,
  recordShown,
  rememberAnswer,
  setFullScreenUp,
  subscribeToFullScreen,
};
