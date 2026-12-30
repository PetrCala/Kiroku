/**
 * The watch's own sign-in, seen from the phone (`WATCH_STANDALONE`). The server
 * gives this phone a single-use link code, `WatchBridge` sends it to the watch
 * with the credential, and the watch trades it for a sign-in of its own. A
 * person who signs out here ends that one too. A login that ends by itself
 * doesn't: the watch goes on logging. Only the iOS bridge uses this.
 */
import type {User} from 'firebase/auth';
import {NativeModules} from 'react-native';
import {KIROKU_DIRECT_PATHS} from '@libs/API/kirokuRoutes';
import * as ApiUtils from '@libs/ApiUtils';
import {getClientHeader} from '@libs/ClientFacts';
import {getEnvironment} from '@libs/Environment/Environment';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import Log from '@libs/Log';
import * as Device from '@userActions/Device';
import CONST from '@src/CONST';
import type {WatchBridgeModule} from './types';

/** Signing in again, also to the same account, makes a new `User`. */
type LinkCode = {user: User; code: string; freshUntil: number};

/** What the watch routes answer. The last two come with a link code only. */
type WatchRouteAnswer = {
  jsonCode?: number;
  linkCode?: string;
  /** Epoch milliseconds */
  expiresAt?: number;
};

const WatchBridge: WatchBridgeModule | undefined = NativeModules?.WatchBridge;

/**
 * A code the watch hasn't used by then is replaced, although it is valid for
 * longer: the watch may have been refused with it, and has no way to say so.
 */
const LINK_CODE_FRESH_MS = 24 * 60 * 60 * 1000;

/** The longest a request for a code may take, so that it can't block the next. */
const LINK_CODE_TIMEOUT_MS = 15 * 1000;

/** Sign-out waits at most this long for each step it takes for the watch. */
const SIGN_OUT_TIMEOUT_MS = 3000;

/**
 * The code the watch hasn't used yet. Only in memory: a new launch asks for a
 * new one, and until that arrives the native module repeats the one it sent.
 */
let linkCode: LinkCode | undefined;

/** Whose code is being asked for, so there is one request at a time. */
let requestingUser: User | undefined;

/** The login a person is signing out of. Nothing more goes to its watch. */
let leavingUser: User | undefined;

/** The unlink on its way, so concurrent sign-outs share one. */
let pendingUnlink: Promise<void> | undefined;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `work`, or a rejection once it has taken too long. */
function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutID: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutID = setTimeout(() => reject(new Error('timed out')), timeoutMs);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timeoutID));
}

/**
 * Calls one of the watch's routes as `user`, beside the API layer (see
 * `KIROKU_DIRECT_PATHS`). Rejects with the status on every refusal, a 401
 * included: whether the login is over is for the app's other requests to say.
 */
async function post(path: string, user: User): Promise<WatchRouteAnswer> {
  // The environment also decides which server `getKirokuApiRoot` names.
  const [token, deviceID, environment] = await Promise.all([
    user.getIdToken(),
    Device.getDeviceID(),
    getEnvironment(),
  ]);
  if (!deviceID) {
    throw new Error('no device ID');
  }
  const response = await fetch(`${ApiUtils.getKirokuApiRoot()}${path}`, {
    method: 'post',
    headers: {
      Authorization: `Bearer ${token}`,
      // eslint-disable-next-line @typescript-eslint/naming-convention -- HTTP header name
      'Content-Type': 'application/json',
      ...getClientHeader(environment),
    },
    body: JSON.stringify({deviceID}),
  });
  if (!response.ok) {
    throw new Error(`status ${response.status}`);
  }
  const answer = (await response.json()) as WatchRouteAnswer;
  // An expired token is refused with a 200 that says 407.
  if (answer.jsonCode === CONST.JSON_CODE.NOT_AUTHENTICATED) {
    throw new Error('expired token');
  }
  return answer;
}

/**
 * Whether the watch may have its own sign-in, or `undefined` while the app has
 * no config yet. The flag reads its default until then, and a `false` would
 * sign out a watch that an override had let in.
 */
function isStandalone(): boolean | undefined {
  return FeatureFlags.hasConfig()
    ? FeatureFlags.isEnabled('WATCH_STANDALONE')
    : undefined;
}

/** The code to send to the watch in this login, if there is one. */
function getLinkCode(user: User): string | undefined {
  return isStandalone() && linkCode?.user === user ? linkCode.code : undefined;
}

/** Whether a person is signing out of this login. */
function isLeaving(user: User): boolean {
  return user === leavingUser;
}

/**
 * Asks the server for a code when the watch needs one: its app is installed, it
 * isn't linked, and the code at hand is missing or no longer fresh. Every
 * sign-in brings a new code, whatever the watch still reports, so the native
 * module says it isn't linked until it has used one from this login. Whatever
 * goes wrong means "not now": nothing is retried here, and the next call to this
 * tries again.
 *
 * @returns whether there is a new code to send
 */
async function refreshLinkCode(): Promise<boolean> {
  if (!WatchBridge) {
    return false;
  }
  if (!isStandalone()) {
    linkCode = undefined;
    return false;
  }
  try {
    const auth = getFirebaseAuth();
    await auth.authStateReady();
    const {isWatchAppInstalled, linkedUid} = await WatchBridge.getWatchState();

    // No `await` between these checks and `requestingUser`, or two callers
    // could both get through.
    const user = auth.currentUser;
    if (!user || isLeaving(user) || linkedUid === user.uid) {
      // The code belongs to a login that ended, or the watch has used it.
      linkCode = undefined;
      return false;
    }
    const hasFreshCode =
      linkCode?.user === user && Date.now() < linkCode.freshUntil;
    if (!isWatchAppInstalled || hasFreshCode || requestingUser === user) {
      return false;
    }
    requestingUser = user;
    try {
      const answer = await withTimeout(
        post(KIROKU_DIRECT_PATHS.WATCH_LINK_CODE, user),
        LINK_CODE_TIMEOUT_MS,
      );
      if (!answer.linkCode || !answer.expiresAt) {
        throw new Error('no code in the answer');
      }
      if (auth.currentUser !== user) {
        return false;
      }
      linkCode = {
        user,
        code: answer.linkCode,
        freshUntil: Math.min(Date.now() + LINK_CODE_FRESH_MS, answer.expiresAt),
      };
      return true;
    } finally {
      if (requestingUser === user) {
        requestingUser = undefined;
      }
    }
  } catch (error) {
    Log.hmmm(`[WatchBridge] Could not get a link code: ${errorMessage(error)}`);
    return false;
  }
}

/**
 * Whether a watch may have its own sign-in for this account. One that got a
 * code keeps it when the flag is switched off later, or while there is no
 * config. With the flag on, any watch with the app counts, because the phone
 * forgets the codes it sent when its app is installed again.
 */
async function mayBeLinked(
  watchBridge: WatchBridgeModule,
  user: User,
): Promise<boolean> {
  const {isWatchAppInstalled, linkCodeSentFor} =
    await watchBridge.getWatchState();
  return (
    linkCodeSentFor === user.uid || (isWatchAppInstalled && !!isStandalone())
  );
}

/**
 * A person is signing out or closing the account. Has the native module store
 * that before Firebase forgets the user: it tells the watch afterwards, also
 * when the app was closed in between. Bounded by SIGN_OUT_TIMEOUT_MS and never
 * rejects.
 */
async function markSignOut(): Promise<void> {
  if (!WatchBridge) {
    return;
  }
  leavingUser = getFirebaseAuth().currentUser ?? undefined;
  try {
    await withTimeout(
      WatchBridge.markSignOut(leavingUser?.uid ?? null),
      SIGN_OUT_TIMEOUT_MS,
    );
  } catch (error) {
    Log.warn(
      `[WatchBridge] Could not store the sign-out: ${errorMessage(error)}`,
    );
  }
}

/**
 * The login goes on after `markSignOut`, as far as this phone knows. What was
 * stored holds until the next credential goes to the watch: if the login ends
 * before that, a person has ended it.
 */
function resumeLogin(): void {
  leavingUser = undefined;
}

/**
 * The sign-out failed after `markSignOut`, and the login goes on. With a new
 * code, because `unlink` may have ended the one at hand.
 */
function cancelSignOut(): void {
  resumeLogin();
  linkCode = undefined;
  WatchBridge?.cancelSignOut();
}

/**
 * Signs out the watches linked through this phone. Called before the phone
 * itself signs out, since the server call needs the login that is about to end.
 * Makes no call when there can't be one. Bounded by SIGN_OUT_TIMEOUT_MS and
 * never rejects. A watch it doesn't reach hears of the sign-out from the phone.
 */
function unlink(): Promise<void> {
  if (!WatchBridge) {
    return Promise.resolve();
  }
  if (pendingUnlink) {
    return pendingUnlink;
  }
  const user = getFirebaseAuth().currentUser;
  if (!user) {
    return Promise.resolve();
  }
  const work = mayBeLinked(WatchBridge, user).then(async isNeeded => {
    // An answer that took too long must not touch the next login's watch.
    if (isNeeded && getFirebaseAuth().currentUser === user) {
      await post(KIROKU_DIRECT_PATHS.WATCH_UNLINK, user);
    }
  });
  pendingUnlink = withTimeout(work, SIGN_OUT_TIMEOUT_MS)
    .catch((error: unknown) => {
      Log.warn(
        `[WatchBridge] Could not unlink the watch: ${errorMessage(error)}`,
      );
    })
    .finally(() => {
      pendingUnlink = undefined;
    });
  return pendingUnlink;
}

export {
  cancelSignOut,
  getLinkCode,
  isLeaving,
  isStandalone,
  markSignOut,
  refreshLinkCode,
  resumeLogin,
  unlink,
};
