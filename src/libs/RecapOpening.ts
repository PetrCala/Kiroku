import {AppState} from 'react-native';
import * as ForegroundSync from '@libs/ForegroundSync';
import getPlatform from '@libs/getPlatform';
import Log from '@libs/Log';
import Visibility from '@libs/Visibility';
import CONST from '@src/CONST';

/**
 * Whether the morning recap may still open by itself (docs/morning-recap.md, 2),
 * or the screen of a big release, which shares its chance (docs/whats-new.md, 3).
 * There's one each time the app comes to the front after it was put away:
 *
 * - `waiting`: they may.
 * - `opening`: the screen of a release is on its way up, and isn't there yet for
 *   anybody. What comes first still ends the chance, and takes it away again.
 * - `opened`: the recap has. That stays so when it's closed again. A recap that
 *   couldn't be finished isn't done, so without this it would be back at once.
 * - `over`: something came first, the screen of a release included.
 *
 * Only the next return makes it `waiting` again, and nothing else does: not a
 * sign-in, and not the screens mounting anew. So it's kept here and not in a
 * component. `useRecapChance` ends it, whether or not the recap is switched on.
 * `MorningRecapGuard` and `WhatsNewOpener` take it.
 */
type RecapChance = 'waiting' | 'opening' | 'opened' | 'over';

/** What came first. Only for the log. */
type RecapChanceEnd =
  | 'time'
  | 'touch'
  | 'button'
  | 'background'
  | 'link'
  | 'notification'
  | 'late'
  | 'screen'
  | 'modal'
  | 'loading'
  | 'onboarding'
  | 'terms'
  | 'invite'
  | 'prompt'
  | 'feedIntro'
  | 'whatsNew';

/** The ways into the app that also say what the user came for. */
const WAYS_IN: readonly RecapChanceEnd[] = ['link', 'notification', 'touch'];

/**
 * How long one of those may come before the return it belongs to. The two are
 * reported right after one another.
 */
const WAY_IN_MS = CONST.MORNING_RECAP.SYNC_WAIT;

let chance: RecapChance = 'waiting';
let seenCount = ForegroundSync.getReturnCount();

/** How many of the returns brought a new chance. */
let returnNo = 0;

/** Whether the screen of a release took this one, also if it was taken away. */
let isTakenByWhatsNew = false;

/**
 * Whether the user sees the app, and it's known what brought them here. Before
 * that nothing may open. `useRecapChance` says so.
 */
let isInSight = false;

let appState = AppState.currentState;

/** Whether the app was in the background since it was last active. */
let wasPutAway = appState === CONST.APP_STATE.BACKGROUND;

/** When somebody asked for something else with the app not in front yet. */
let wayInAt: number | undefined;

/** Since when the five seconds count. `undefined` until they do. */
let countedFrom: number | undefined;

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach(listener => listener());
}

function setChance(value: RecapChance): void {
  if (value === chance) {
    return;
  }
  chance = value;
  notify();
}

/** How long ago something was. A clock that was set back makes it long ago. */
function getElapsed(since: number): number {
  const elapsed = Date.now() - since;
  return elapsed < 0 ? Number.POSITIVE_INFINITY : elapsed;
}

AppState.addEventListener('change', state => {
  if (state === CONST.APP_STATE.BACKGROUND) {
    wasPutAway = true;
    endChance('background');
  } else if (appState === CONST.APP_STATE.ACTIVE) {
    wasPutAway = false;
  }
  appState = state;
});

// Not every return that asks the server anew is one here. On iOS, Control Center,
// a notification pulled down or a Face ID check take the app to `inactive` and
// back. The user never left, so nothing changes: a recap they have put off stays
// away, and one that's still waiting has the rest of its five seconds. A browser
// has no such state, and `addCameToFrontListener` spaces its returns out.
ForegroundSync.subscribe(() => {
  const count = ForegroundSync.getReturnCount();
  if (count === seenCount) {
    return;
  }
  seenCount = count;
  if (!wasPutAway && getPlatform() !== CONST.PLATFORM.WEB) {
    // A tap in Notification Center came for this, and not for a later return.
    wayInAt = undefined;
    return;
  }
  wasPutAway = false;
  returnNo += 1;
  isTakenByWhatsNew = false;
  countedFrom = undefined;
  const isTaken = wayInAt !== undefined && getElapsed(wayInAt) < WAY_IN_MS;
  wayInAt = undefined;
  chance = isTaken ? 'over' : 'waiting';
  notify();
});

function getChance(): RecapChance {
  return chance;
}

/** `useSyncExternalStore` snapshot for who only cares about that. */
function hasOpened(): boolean {
  return chance === 'opened';
}

/** Which return the chance belongs to. 0 for the launch. */
function getReturnNo(): number {
  return returnNo;
}

/**
 * Whether the screen of a release opened on this return. Kiroku Plus's own page
 * stays away for the rest of it.
 */
function hasWhatsNewOpened(): boolean {
  return isTakenByWhatsNew;
}

function setInSight(value: boolean): void {
  if (value === isInSight) {
    return;
  }
  isInSight = value;
  notify();
}

/**
 * Whether the screen of a release may open now, or is on its way up. The recap
 * has the same from `useRecapChance`.
 */
function isOpenToWhatsNew(): boolean {
  return isInSight && (chance === 'waiting' || chance === 'opening');
}

/** Hear of every change of the chance, and of every new one. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Something came before the recap, so it waits for the next return. Changes
 * nothing once it's `opened` or `over`. The time doesn't run out for a screen
 * that's on its way up: it began in time.
 *
 * A tap on a notification or a link is what brings the app to the front, and is
 * often reported before the app counts as being there. It belongs to the return
 * that follows then, not to the one before.
 */
function endChance(reason: RecapChanceEnd): void {
  const isInFront = Visibility.isVisible() && Visibility.hasFocus();
  if (!isInFront && WAYS_IN.includes(reason)) {
    wayInAt = Date.now();
  }
  const isOpening = chance === 'opening' && reason !== 'time';
  if (chance !== 'waiting' && !isOpening) {
    return;
  }
  Log.info('[RecapOpening] The recap waits for the next return', false, {
    reason,
  });
  setChance('over');
}

/** The recap is opening. Say it before it does. */
function markOpened(): void {
  setChance('opened');
}

/**
 * The screen of a release starts to come up, if nothing has come before it.
 *
 * @returns Whether it may
 */
function startWhatsNew(): boolean {
  if (chance !== 'waiting' || !isInTime()) {
    return false;
  }
  isTakenByWhatsNew = true;
  setChance('opening');
  return true;
}

/** The user can see the app from now on, so the time runs. */
function startCounting(): void {
  countedFrom = Date.now();
}

/** Whether it's still early enough. A busy phone can run its timers late. */
function isInTime(): boolean {
  return (
    countedFrom !== undefined &&
    getElapsed(countedFrom) < CONST.MORNING_RECAP.SYNC_WAIT
  );
}

export {
  endChance,
  getChance,
  getReturnNo,
  hasOpened,
  hasWhatsNewOpened,
  isInTime,
  isOpenToWhatsNew,
  markOpened,
  setInSight,
  startCounting,
  startWhatsNew,
  subscribe,
};
export type {RecapChance, RecapChanceEnd};
