/**
 * The boot splash gate: which conditions hold the splash up, when each one
 * resolved, and what finally let the splash go.
 *
 * This file is the pure half (state, reducer, selectors). The React half is
 * `useBootGate`, which owns the clock and the deadlines and is mounted once, in
 * Kiroku. Each gate reports itself with `markReady(gate)`; nothing else decides
 * whether the splash may hide.
 *
 * Why each gate exists (each one fixed a real bug, so keep them):
 *
 * - `navigation`: React Navigation's container is ready. Hiding earlier shows
 *   NavigationContainer's white appBG for a frame.
 * - `auth`: Firebase `onAuthStateChanged` has fired, so we know which stack
 *   (signed in or out) renders under the splash. `HAS_CHECKED_AUTO_LOGIN` used
 *   to be the only signal, and navigating straight to /auth (skipping
 *   InitialScreen, its normal setter) pinned the splash; auth is the signal
 *   every boot gets.
 * - `theme`: Onyx has hydrated PREFERRED_THEME. Hiding before that renders one
 *   frame of the light theme and then the stored dark one: a white flash.
 * - `onyxMigrated`: `migrateOnyx` settled. It gates the whole navigator, and it
 *   caps itself at `BOOT_SPLASH_MIGRATION_TIMEOUT_MS` so a hung migration can't
 *   pin the splash (see migrateOnyx.ts).
 * - `userData`, `preferences`, `coldStartRoute` (signed in only, together the
 *   "auth data" gate): the user's RTDB record and preferences have hydrated and
 *   the live-session cold-start route is decided. AuthScreens reports them, so
 *   Home paints real content and OnboardingGuard can redirect without flicker,
 *   and a cold start into a live session doesn't flash Home first. They are
 *   stamped separately so a slow boot says which one was late.
 *
 * Deadlines (armed at mount by `useBootGate`, only while the splash is up):
 *
 * - `authDataCap` (`BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS`): stops waiting for the
 *   auth data inputs. AuthScreens is lazy-loaded and mounts only after auth
 *   resolves, so when its chunk-load or mount loses the boot race the inputs
 *   never arrive; that deadlocked the splash once. The cap is armed from mount,
 *   not from auth: arming it on auth restarted the budget after a slow
 *   `onAuthStateChanged`, pushing the real cap out to (auth latency + 3s). It
 *   releases only the auth data gate, never `auth` itself.
 * - `forceHide` (`BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS`): the last resort. Opens
 *   the gate whatever is still pending, so a stuck boot can't pin the overlay
 *   (on web the #splash div swallows every tap, so the app would be visible but
 *   dead). Reported to Crashlytics, as is the stuck-splash log one second
 *   earlier.
 *
 * The native dissolve (`canDissolveNativeSplash`, native only):
 *
 * The splash on screen is two layers drawn to match pixel for pixel: the native
 * one (the iOS storyboard subview, the Android BootSplashDialog) and the JS
 * overlay in SplashScreenHider under it. Swapping the native layer for the
 * overlay changes nothing visible, so it doesn't have to wait for the gate;
 * only the overlay's exit, which uncovers the app, does.
 *
 * The native layer may dissolve once `navigation` and `theme` are in. Both land
 * within tens of milliseconds of mount (`navigation` at about 20ms on iOS 1.0.3
 * staging, long before any screen mounts: the stacks are lazy and wait for
 * `auth`). So the dissolve runs right after the first commits, and the overlay
 * alone covers the app for the rest of the boot. `navigation` means
 * NavigationContainer's first mount, the one that can show its white appBG,
 * happened under both layers. `theme` means the stored theme's status bar style
 * is applied before the Android dialog, which owns the system bars while it's
 * up, hands them to the activity. Neither says the overlay is painted: the
 * hider checks that itself (its logo is in its native view) before it starts
 * the dissolve.
 */
import type {TupleToUnion, ValueOf} from 'type-fest';
import type {MigrateOnyxResult as MigrationResult} from '@libs/migrateOnyx';

const BOOT_GATES = [
  'navigation',
  'auth',
  'theme',
  'onyxMigrated',
  'userData',
  'preferences',
  'coldStartRoute',
] as const;

type BootGateName = TupleToUnion<typeof BOOT_GATES>;

/** The inputs of the auth data gate, which only a signed-in boot waits for. */
const AUTH_DATA_INPUTS = [
  'userData',
  'preferences',
  'coldStartRoute',
] as const satisfies readonly BootGateName[];

const BOOT_DEADLINE = {
  AUTH_DATA_CAP: 'authDataCap',
  FORCE_HIDE: 'forceHide',
} as const;

type BootDeadline = ValueOf<typeof BOOT_DEADLINE>;

/**
 * What let the splash go: every gate it waited on (`gates`), the auth data cap
 * standing in for a missing input (`authDataCap`), the force-hide net
 * (`forceHide`), or nothing at all (`none`), when the splash was taken down
 * outside the gate, as the force-update screen does.
 */
type BootRelease = 'gates' | BootDeadline | 'none';

type BootGateState = {
  /** Milliseconds from gate mount to the moment each gate resolved. */
  readyAt: Partial<Record<BootGateName, number>>;
  /** Unknown until the first auth event. */
  isSignedIn: boolean | undefined;
  migrationResult: MigrationResult | undefined;
  /** Milliseconds from gate mount to the moment each deadline fired. */
  firedAt: Partial<Record<BootDeadline, number>>;
  /** When the gate opened. Sticky: once open it never closes again. */
  releasedAt: number | undefined;
  releasedBy: Exclude<BootRelease, 'none'> | undefined;
  /** When the splash was fully off the screen. */
  hiddenAt: number | undefined;
};

type BootGateAction =
  | {type: 'markReady'; gate: BootGateName; at: number}
  | {type: 'markNotReady'; gates: readonly BootGateName[]}
  | {type: 'markAuth'; isSignedIn: boolean; at: number}
  | {type: 'markOnyxMigrated'; result: MigrationResult; at: number}
  | {type: 'deadline'; deadline: BootDeadline; at: number}
  | {type: 'splashHidden'; at: number};

function getInitialBootGateState(): BootGateState {
  return {
    readyAt: {},
    isSignedIn: undefined,
    migrationResult: undefined,
    firedAt: {},
    releasedAt: undefined,
    releasedBy: undefined,
    hiddenAt: undefined,
  };
}

function isReady(state: BootGateState, gate: BootGateName): boolean {
  return state.readyAt[gate] !== undefined;
}

/**
 * Whether the native splash may dissolve onto the JS overlay. Independent of
 * the release: the overlay stays up until the gate opens either way.
 */
function canDissolveNativeSplash(state: BootGateState): boolean {
  return isReady(state, 'navigation') && isReady(state, 'theme');
}

/** All three auth data inputs arrived (the cap doesn't count). */
function hasAuthData(state: BootGateState): boolean {
  return AUTH_DATA_INPUTS.every(gate => isReady(state, gate));
}

/**
 * Gates the splash is still waiting on, in declaration order. The auth data
 * inputs count only while the boot may be signed in and the cap hasn't fired.
 */
function getPendingGates(state: BootGateState): BootGateName[] {
  const isAuthDataWaived =
    state.isSignedIn === false ||
    state.firedAt[BOOT_DEADLINE.AUTH_DATA_CAP] !== undefined;
  return BOOT_GATES.filter(gate => {
    if (isReady(state, gate)) {
      return false;
    }
    const isAuthDataInput = (AUTH_DATA_INPUTS as readonly string[]).includes(
      gate,
    );
    return !(isAuthDataInput && isAuthDataWaived);
  });
}

/** What would open the gate in this state, if anything. */
function getRelease(
  state: BootGateState,
): Exclude<BootRelease, 'none'> | undefined {
  if (state.firedAt[BOOT_DEADLINE.FORCE_HIDE] !== undefined) {
    return BOOT_DEADLINE.FORCE_HIDE;
  }
  // `auth` stays pending until it resolves, so `isSignedIn` is known here.
  if (getPendingGates(state).length > 0) {
    return undefined;
  }
  return state.isSignedIn && !hasAuthData(state)
    ? BOOT_DEADLINE.AUTH_DATA_CAP
    : 'gates';
}

function applyAction(
  state: BootGateState,
  action: BootGateAction,
): BootGateState {
  switch (action.type) {
    case 'markReady':
      if (isReady(state, action.gate)) {
        return state;
      }
      return {...state, readyAt: {...state.readyAt, [action.gate]: action.at}};
    case 'markNotReady': {
      if (!action.gates.some(gate => isReady(state, gate))) {
        return state;
      }
      const readyAt = {...state.readyAt};
      action.gates.forEach(gate => {
        delete readyAt[gate];
      });
      return {...state, readyAt};
    }
    case 'markAuth':
      return {
        ...state,
        isSignedIn: action.isSignedIn,
        readyAt: isReady(state, 'auth')
          ? state.readyAt
          : {...state.readyAt, auth: action.at},
      };
    case 'markOnyxMigrated':
      if (isReady(state, 'onyxMigrated')) {
        return state;
      }
      return {
        ...state,
        migrationResult: action.result,
        readyAt: {...state.readyAt, onyxMigrated: action.at},
      };
    case 'deadline':
      if (state.firedAt[action.deadline] !== undefined) {
        return state;
      }
      return {
        ...state,
        firedAt: {...state.firedAt, [action.deadline]: action.at},
      };
    case 'splashHidden':
      if (state.hiddenAt !== undefined) {
        return state;
      }
      return {...state, hiddenAt: action.at};
    default:
      return state;
  }
}

/**
 * Applies the action, then opens the gate if it just became openable. Gates
 * keep updating after the splash is gone (Kiroku reads `navigation` and
 * `onyxMigrated` for the rest of the session), but the release is decided once.
 */
function bootGateReducer(
  state: BootGateState,
  action: BootGateAction,
): BootGateState {
  const next = applyAction(state, action);
  if (
    next === state ||
    next.releasedAt !== undefined ||
    next.hiddenAt !== undefined ||
    !('at' in action)
  ) {
    return next;
  }
  const releasedBy = getRelease(next);
  if (!releasedBy) {
    return next;
  }
  return {...next, releasedAt: action.at, releasedBy};
}

/** One boot, summarized when the splash is gone. Aggregate timings only. */
type BootTimeline = {
  readyAt: Partial<Record<BootGateName, number>>;
  /** When the gate opened; absent when the splash went away without it. */
  releasedAt: number | undefined;
  releasedBy: BootRelease;
  hiddenAt: number;
  /** `unknown` when auth never resolved before the splash went away. */
  signedIn: 'yes' | 'no' | 'unknown';
  migrationResult: MigrationResult | 'pending';
  /**
   * AppState when the gate mounted: anything but `active` means the launch
   * started without the user looking (iOS prewarm, a push wake), so its
   * timings measure the OS, not what anyone saw.
   */
  appStateAtMount: string;
  /** Time spent in the background while the splash was up. */
  backgroundMs: number;
  /** Process spawn to gate mount, where the native launch mark exists. */
  mountMsSinceProcessStart: number | undefined;
};

type BootTimelineContext = Pick<
  BootTimeline,
  'hiddenAt' | 'appStateAtMount' | 'backgroundMs' | 'mountMsSinceProcessStart'
>;

function buildBootTimeline(
  state: BootGateState,
  context: BootTimelineContext,
): BootTimeline {
  let signedIn: BootTimeline['signedIn'] = 'unknown';
  if (state.isSignedIn !== undefined) {
    signedIn = state.isSignedIn ? 'yes' : 'no';
  }
  return {
    ...context,
    readyAt: {...state.readyAt},
    releasedAt: state.releasedAt,
    releasedBy: state.releasedBy ?? 'none',
    signedIn,
    migrationResult: state.migrationResult ?? 'pending',
  };
}

export {
  AUTH_DATA_INPUTS,
  BOOT_DEADLINE,
  BOOT_GATES,
  bootGateReducer,
  buildBootTimeline,
  canDissolveNativeSplash,
  getInitialBootGateState,
  getPendingGates,
  isReady,
};
export type {
  BootDeadline,
  BootGateAction,
  BootGateName,
  BootGateState,
  BootRelease,
  BootTimeline,
  MigrationResult,
};
