import type {OnyxEntry} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import addCameToFrontListener from '@libs/addCameToFrontListener';
import * as ForegroundSync from '@libs/ForegroundSync';
import Log from '@libs/Log';
import * as NetworkStore from '@libs/Network/NetworkStore';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import NetworkConnection from '@libs/NetworkConnection';
import * as Trail from '@libs/Trail';
import ONYXKEYS from '@src/ONYXKEYS';
import * as App from './App';

// Module state read by `catchUp`, which runs outside any React tree.
let lastUpdateIDAppliedToClient: OnyxEntry<number>;
Onyx.connectWithoutView({
  key: ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
  callback: value => {
    lastUpdateIDAppliedToClient = value;
  },
});

let isLoadingApp: OnyxEntry<boolean>;
// Whether the app came to the front while OpenApp was loading, and still has to
// catch up for that.
let isCatchUpDue = false;
Onyx.connectWithoutView({
  key: ONYXKEYS.IS_LOADING_APP,
  callback: value => {
    isLoadingApp = value;
    // `undefined` is a sign-out.
    if (value === false && isCatchUpDue) {
      // Not from inside the update that brings the answer in.
      setTimeout(catchUpIfDue, 0);
    }
  },
});

/**
 * Fetch whatever the client missed while it was offline or in the background.
 *
 * `ReconnectApp` carries the last update this client applied, so the server
 * replays only the missed updates from its update log (or answers with the
 * full payload when the gap is too wide). It is a queued write with a conflict
 * resolver, so a burst of triggers collapses into one request, and it runs
 * after any writes that were queued while offline.
 *
 * While OpenApp is still loading, it is skipped: the pending OpenApp brings the
 * full state anyway. It may be waiting in a stalled queue, so that is started.
 */
function catchUp(reason: string, trailReason: Trail.CatchUpReason) {
  if (isLoadingApp) {
    Log.info(
      `[Reconnect] Skipping catch-up (${reason}): OpenApp is still loading`,
    );
    SequentialQueue.flush();
    return;
  }
  Log.info(
    `[Reconnect] Catching up (${reason}) from update ${lastUpdateIDAppliedToClient ?? 'none'}`,
  );
  Trail.add('reconnect_catch_up', {reason: trailReason});
  App.reconnectApp(lastUpdateIDAppliedToClient);
}

/**
 * Catch up on what was missed before the app came to the front. An OpenApp that
 * is still loading was asked for before that, and the server may have answered
 * it before too. So this one is only put off until the OpenApp is done.
 */
function catchUpOnReturn() {
  isCatchUpDue = !!isLoadingApp;
  catchUp('app returned to the foreground', 'foreground');
}

function catchUpIfDue() {
  if (!isCatchUpDue) {
    return;
  }
  catchUpOnReturn();
}

/**
 * Catch up whenever the client may have missed updates: connectivity resumed,
 * the realtime connection or auth came back, or the app returned to the
 * foreground (Pusher doesn't deliver while backgrounded). On web the last is
 * the tab getting focus: its socket usually stays connected, but a browser can
 * freeze a tab in the background. Call it once the user is signed in; the
 * returned function stops it (on sign-out).
 */
function subscribeToReconnect(): () => void {
  const unsubscribers = [
    NetworkStore.onReconnection(() =>
      catchUp('connectivity resumed', 'connectivity_resumed'),
    ),
    NetworkConnection.onReconnect(() =>
      catchUp('realtime or auth reconnected', 'realtime_or_auth_reconnected'),
    ),
    addCameToFrontListener(() => {
      ForegroundSync.markCameToFront();
      catchUpOnReturn();
    }),
  ];
  return () => {
    isCatchUpDue = false;
    unsubscribers.forEach(unsubscribe => unsubscribe());
  };
}

// eslint-disable-next-line import/prefer-default-export
export {subscribeToReconnect};
