/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not actual call sites */

/**
 * Pre-launch security audit, Finding 1.1: sign-out must purge the previous
 * user's data from the on-device Onyx store instead of leaking it across an
 * account switch on the same device (and account deletion, which runs this same
 * `cleanupSession` path via CloseAccount). The fix inverts the model:
 * `cleanupSession()` calls `Onyx.clear(KEYS_TO_PRESERVE)`, so every per-user key
 * is cleared BY DEFAULT and only a minimal device-/build-level allowlist
 * survives. A key added later is therefore cleared-by-default, not
 * leaked-by-default.
 *
 * These tests pin:
 *  - the wiring: `cleanupSession` purges through a single
 *    `Onyx.clear(KEYS_TO_PRESERVE)` and never falls back to a per-key denylist
 *    (no stray `Onyx.set(piiKey, null)`), while still tearing down the realtime
 *    socket, the request queue, the updates waiting on it, and timing data;
 *  - the allowlist: `KEYS_TO_PRESERVE` keeps the device/UI keys and EXCLUDES
 *    every sensitive key the audit flagged — which, under `Onyx.clear`'s
 *    "clear everything except the preserved keys" contract, is exactly what
 *    guarantees those keys are wiped.
 */
import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import {KEYS_TO_PRESERVE} from '@userActions/App';
import * as Session from '@userActions/Session';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as SessionDelete from '@userActions/SessionDelete';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';
import HttpUtils from '@libs/HttpUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as Pusher from '@libs/Pusher/pusher';
import Timing from '@userActions/Timing';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    clear: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

// App.ts (imported for KEYS_TO_PRESERVE) pulls the API/navigation graph; stub the
// heavy edges so importing it stays inert under jest.
jest.mock('@libs/API', () => ({
  write: jest.fn(),
  read: jest.fn(),
  makeRequestWithSideEffects: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    isNavigationReady: jest.fn(() => Promise.resolve()),
    forgetTabs: jest.fn(),
    goBack: jest.fn(),
    navigate: jest.fn(),
    waitForProtectedRoutes: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock('@libs/Navigation/navigationRef', () => ({
  __esModule: true,
  default: {current: null},
}));
jest.mock('@libs/Navigation/currentUrl', () => ({
  __esModule: true,
  default: jest.fn(() => ''),
}));
jest.mock('@libs/setCalendarLocale', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {cancelPendingRequests: jest.fn()},
}));

// Session.ts side-effect collaborators — assert on `Pusher.disconnect` and
// `PersistedRequests.clear`; the rest just need to exist.
jest.mock('@libs/Pusher/pusher', () => ({disconnect: jest.fn()}));
jest.mock('@userActions/Nearby', () => ({
  forgetNearby: jest.fn(),
}));
jest.mock('@userActions/PersistedRequests', () => ({clear: jest.fn()}));
jest.mock('@userActions/QueuedOnyxUpdates', () => ({clear: jest.fn()}));
jest.mock('@userActions/SessionDelete', () => ({
  forgetHeldSessionDelete: jest.fn(),
  sendHeldSessionDeleteBeforeSignOut: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/Subscriptions', () => ({
  forget: jest.fn(),
  identify: jest.fn(),
  initialize: jest.fn(),
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {clearData: jest.fn(), start: jest.fn(), end: jest.fn()},
}));
jest.mock('@libs/ErrorUtils', () => ({
  raiseAppError: jest.fn(),
  getMicroSecondOnyxError: jest.fn(),
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    hmmm: jest.fn(),
    alert: jest.fn(),
  },
}));
jest.mock('@userActions/Session/clearCache', () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve()),
}));
jest.mock('firebase/auth', () => ({signOut: jest.fn(() => Promise.resolve())}));

describe('Session.cleanupSession – Onyx purge wiring', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('purges the store with a single Onyx.clear(KEYS_TO_PRESERVE)', () => {
    Session.cleanupSession();

    expect(Onyx.clear).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Onyx.clear).mock.calls[0][0]).toEqual(KEYS_TO_PRESERVE);
  });

  it('does NOT fall back to a per-key denylist (no stray Onyx.set)', () => {
    // The whole point of the inversion: clearing is by-default, so there must be
    // no hand-maintained `Onyx.set(key, null)` calls that a future key could slip
    // past.
    Session.cleanupSession();

    // eslint-disable-next-line rulesdir/prefer-actions-set-data -- asserting the action does NOT touch Onyx.set; this is a negative assertion, not a write site
    expect(Onyx.set).not.toHaveBeenCalled();
  });

  it('cancels what is still in flight before the store is cleared', () => {
    Session.cleanupSession();

    const cancel = jest.mocked(HttpUtils.cancelPendingRequests);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(Onyx.clear).mock.invocationCallOrder[0],
    );
  });

  it('forgets their last session and that they lack Plus, in a key that is kept', () => {
    Session.cleanupSession();

    // eslint-disable-next-line rulesdir/prefer-actions-set-data -- asserting on the mocked Onyx, not a write site
    expect(Onyx.merge).toHaveBeenCalledWith(ONYXKEYS.PLUS_NUDGES, {
      momentAt: null,
      withoutPlus: null,
    });
  });

  it('forgets the tabs, so that the next sign-in opens on Home', async () => {
    Session.cleanupSession();
    await Promise.resolve();

    expect(Navigation.forgetTabs).toHaveBeenCalled();
  });

  it('still tears down the socket, request queue, and timing data', () => {
    Session.cleanupSession();

    expect(Pusher.disconnect).toHaveBeenCalledTimes(1);
    expect(PersistedRequests.clear).toHaveBeenCalledTimes(1);
    expect(QueuedOnyxUpdates.clear).toHaveBeenCalledTimes(1);
    expect(SessionDelete.forgetHeldSessionDelete).toHaveBeenCalledTimes(1);
    expect(Timing.clearData).toHaveBeenCalledTimes(1);
  });
});

describe('KEYS_TO_PRESERVE allowlist', () => {
  it('keeps only the non-sensitive device/build/UI keys', () => {
    expect(KEYS_TO_PRESERVE).toEqual(
      expect.arrayContaining([
        ONYXKEYS.DEVICE_ID,
        ONYXKEYS.NETWORK,
        ONYXKEYS.PREFERRED_THEME,
        ONYXKEYS.NVP_PREFERRED_LOCALE,
        ONYXKEYS.IS_BETA,
        ONYXKEYS.TIPS_GIVEN,
        ONYXKEYS.TIP_JAR_PROMPT,
        ONYXKEYS.PLUS_NUDGES,
        ONYXKEYS.PLUS_LAB,
        ONYXKEYS.IS_SERVING_DETAILS_EXPANDED,
        ONYXKEYS.DRINK_BUTTONS_LAYOUT,
      ]),
    );
  });

  it('keeps what was turned off and never confirmed, by user', () => {
    // The one key about an account: without it, nearby friends turned off
    // offline is on again after the next sign-in.
    expect(KEYS_TO_PRESERVE).toContain(ONYXKEYS.NEARBY_OWED_TURN_OFFS);
  });

  it('excludes every sensitive / per-user key so they are cleared by default', () => {
    // Single-value PII + per-user state flagged by the audit, plus the auth keys
    // (Kiroku auth is Firebase-gated, so SESSION/CREDENTIALS are pure leak
    // surface) and the bootstrap flag that must reset between accounts.
    const mustBeCleared = [
      ONYXKEYS.USER_PRIVATE_DATA,
      ONYXKEYS.PLUS_STORE_STATE,
      ONYXKEYS.DATA_VISIBILITY,
      ONYXKEYS.PREFERENCES,
      ONYXKEYS.USER_DATA_LIST,
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
      ONYXKEYS.FEEDBACK_LIST,
      ONYXKEYS.BUG_LIST,
      ONYXKEYS.SESSION,
      ONYXKEYS.CREDENTIALS,
      ONYXKEYS.IS_LOADING_APP,
      // app/open's "user record delivered" proof (#1435): must not survive a
      // sign-out, or a returning user could be dropped into onboarding.
      ONYXKEYS.USER_DATA_HYDRATED,
      ONYXKEYS.SYNCED_AS_OF,
      ONYXKEYS.NVP_ONBOARDING,
      ONYXKEYS.NVP_TERMS_ACCEPTED_VERSION,
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      // Collection prefixes — Onyx.clear wipes their member keys too.
      ONYXKEYS.COLLECTION.DRINKING_SESSION,
      ONYXKEYS.COLLECTION.SESSION_LOCATIONS,
      ONYXKEYS.COLLECTION.JOINED_SESSION,
      ONYXKEYS.COLLECTION.JOINED_ENTRIES,
    ];

    mustBeCleared.forEach(key => {
      expect(KEYS_TO_PRESERVE).not.toContain(key);
    });
  });
});
