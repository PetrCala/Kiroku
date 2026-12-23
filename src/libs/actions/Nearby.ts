import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import type {NearbyCell} from '@libs/Nearby/cell';
import getNearbyCell from '@libs/Nearby/getNearbyCell';
import isNearbyFriendsEnabled from '@libs/Nearby/isNearbyFriendsEnabled';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import otherTabs from '@libs/Nearby/otherTabs';
import {setIsLocationRough} from '@libs/Nearby/roughLocation';
import {isTurnedOnHere} from '@libs/Nearby/rules';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import getLocationAccess from '@libs/Permissions/getLocationAccess';
import Visibility from '@libs/Visibility';
import * as Device from '@userActions/Device';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId, Preferences} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Response from '@src/types/onyx/Response';

/**
 * Nearby friends (docs/nearby-join.md), backed by kiroku-api `/v1/nearby/*`.
 *
 * Everything here is a direct request except turning things off. A square, or an
 * answer to a match, that sat in the stored queue and went out an hour later
 * would be wrong. Turning off is the other way round: it holds on this phone at
 * once, offline too, and the queue tells the server when it can.
 *
 * What the server says about who is nearby goes to `matchesStore`, in memory.
 */

/** After a ping that didn't get through, the next few tries come sooner. */
const RETRY_AFTER_MS = 60 * 1000;
const MAX_QUICK_RETRIES = 3;

/** How long a write gets to reach the server before something that needs it. */
const QUEUE_TIMEOUT_MS = 10 * 1000;

/**
 * - `sent`: the server has the square.
 * - `failed`: it didn't get there. Worth another try soon.
 * - `skipped`: there was nothing to send, or no longer a reason to.
 */
type PingOutcome = 'sent' | 'failed' | 'skipped';

let preferences: Preferences | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.PREFERENCES,
  callback: value => {
    preferences = value;
  },
});

let liveSessionID: DrinkingSessionId | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.ONGOING_SESSION_DATA,
  callback: value => {
    liveSessionID = value?.ongoing ? value.id : undefined;
  },
});

/**
 * Goes up whenever what was asked for stops being wanted: the session ended or
 * became another one, the user turned this off or signed out. An answer to a
 * request from before that is dropped.
 */
let period = 0;

/**
 * Requests are numbered as they go out, and an answer older than the newest one
 * applied is dropped, so a slow read can't bring back what a later one removed.
 */
let requestNumber = 0;
let newestAppliedNumber = 0;

/** The last square the server took, and when. In memory only. */
let lastSent:
  {sessionID: DrinkingSessionId; sentAt: number; cell: NearbyCell} | undefined;

/** The session `startSendingPings` is running for. */
let sendingFor: DrinkingSessionId | undefined;

/** The ping on its way, so that two callers share one. */
let pingInFlight:
  {sessionID: DrinkingSessionId; promise: Promise<PingOutcome>} | undefined;

/** `/clear` goes out once each time the system permission is found missing. */
let hasClearedForPermission = false;

otherTabs.onPingInOtherTab(ping => {
  if (ping.sessionID !== liveSessionID) {
    return;
  }
  lastSent = ping;
});

/** This device's id. Every nearby request needs one. */
async function getDeviceID(): Promise<string> {
  const deviceID = await Device.getDeviceID();
  if (!deviceID) {
    throw new Error('This device has no id yet');
  }
  return deviceID;
}

/** Put an answer's matches in the store, unless they come too late. */
function applyAnswer(
  response: Response | void,
  askedIn: {period: number; number: number},
): void {
  if (
    !response?.nearbyMatches ||
    askedIn.period !== period ||
    askedIn.number < newestAppliedNumber
  ) {
    return;
  }
  newestAppliedNumber = askedIn.number;
  MatchesStore.setMatches(response.nearbyMatches);
}

function startRequest(): {period: number; number: number} {
  requestNumber += 1;
  return {period, number: requestNumber};
}

/**
 * Forget the matches, the last square and everything still on its way. For the
 * end of a session, turning this off, and sign-out.
 */
function forgetNearby(): void {
  period += 1;
  lastSent = undefined;
  pingInFlight = undefined;
  setIsLocationRough(false);
  MatchesStore.clearMatches();
}

/**
 * Read who might be nearby. Called when the app comes to the front during a
 * live session, and when the server says that something changed.
 */
async function readNearbyMatches(): Promise<void> {
  if (!isNearbyFriendsEnabled() || !liveSessionID) {
    return;
  }
  const asked = startRequest();
  try {
    const deviceId = await getDeviceID();
    if (!isTurnedOnHere(preferences, deviceId)) {
      return;
    }
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- the answer goes to memory, not Onyx, and only if it's still wanted by then
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_NEARBY_MATCHES,
      {deviceId},
    );
    applyAnswer(response, asked);
  } catch {
    // The next ping brings them.
  }
}

/** Delete the user's square and cards on the server. Never rejects. */
async function clearOnServer(): Promise<void> {
  try {
    const deviceId = await getDeviceID();
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: it's for right now, and sign-out empties the queue
    await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.CLEAR_NEARBY,
      {deviceId},
    );
  } catch {
    // The server drops the square by itself after half an hour.
  }
}

/** The session itself may still be on its way to the server. Wait for it. */
async function waitForSessionToReachServer(
  sessionID: DrinkingSessionId,
): Promise<boolean> {
  if (!DrinkingSession.hasPendingSessionWrite(sessionID)) {
    return true;
  }
  await waitForQueue();
  return !DrinkingSession.hasPendingSessionWrite(sessionID);
}

/** Give the stored queue a chance to empty. */
async function waitForQueue(): Promise<void> {
  SequentialQueue.flush();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    SequentialQueue.waitForIdle(),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, QUEUE_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
}

async function sendPing(sessionID: DrinkingSessionId): Promise<PingOutcome> {
  const startedIn = period;
  // Turned off, made private, another session, another user, or the app left
  // the screen: a square read for what was true a moment ago must not go out.
  const isStillWanted = () =>
    startedIn === period &&
    sendingFor === sessionID &&
    liveSessionID === sessionID &&
    Visibility.isVisible();

  const access = await getLocationAccess();
  if (!isStillWanted()) {
    return 'skipped';
  }
  if (access === 'none') {
    if (!hasClearedForPermission) {
      hasClearedForPermission = true;
      MatchesStore.clearMatches();
      clearOnServer();
    }
    return 'skipped';
  }
  hasClearedForPermission = false;
  if (access === 'approximate') {
    return 'skipped';
  }

  try {
    if (!(await waitForSessionToReachServer(sessionID))) {
      return 'failed';
    }
    if (!isStillWanted()) {
      return 'skipped';
    }
    const reading = await getNearbyCell(lastSent?.cell);
    const deviceId = await getDeviceID();
    if (!isStillWanted()) {
      return 'skipped';
    }
    setIsLocationRough(reading.status === 'rough');
    if (reading.status !== 'ok' || !isTurnedOnHere(preferences, deviceId)) {
      return 'skipped';
    }

    const asked = startRequest();
    const {cell} = reading;
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: a square sent late is wrong
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING,
      {deviceId, sessionId: sessionID, cell},
    );
    if (startedIn === period) {
      lastSent = {sessionID, sentAt: Date.now(), cell};
      otherTabs.tellOtherTabs(lastSent);
    }
    applyAnswer(response, asked);
    return 'sent';
  } catch (error) {
    // Turned off or taken over by another device, or switched off for
    // everybody. Nobody can be nearby then, and trying again won't help.
    if (
      error instanceof HttpsError &&
      Number(error.status) === CONST.HTTP_STATUS.FORBIDDEN
    ) {
      if (startedIn === period) {
        MatchesStore.clearMatches();
      }
      return 'skipped';
    }
    return 'failed';
  }
}

/** Send one square, or join in on the one being sent for the same session. */
function sendPingOnce(sessionID: DrinkingSessionId): Promise<PingOutcome> {
  if (pingInFlight?.sessionID === sessionID) {
    return pingInFlight.promise;
  }
  const current = {
    sessionID,
    promise: sendPing(sessionID).finally(() => {
      if (pingInFlight === current) {
        pingInFlight = undefined;
      }
    }),
  };
  pingInFlight = current;
  return current.promise;
}

/** How long until a session's next square may go out. Zero for a new session. */
function getWaitForNextPing(sessionID: DrinkingSessionId): number {
  if (lastSent?.sessionID !== sessionID) {
    return 0;
  }
  return Math.max(
    0,
    lastSent.sentAt + CONST.NEARBY.SEND_INTERVAL_MS - Date.now(),
  );
}

/**
 * Send the phone's square now and every five minutes from then on, until the
 * returned function is called. Starting again within the five minutes waits out
 * the rest of them, so leaving the app and coming back sends nothing extra.
 *
 * Each square is one reading of the position. Nothing watches it in between.
 */
function startSendingPings(sessionID: DrinkingSessionId): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;
  let failures = 0;
  sendingFor = sessionID;

  const schedule = (delay: number) => {
    timer = setTimeout(() => {
      const wait = getWaitForNextPing(sessionID);
      if (wait > 0) {
        // Another tab has sent one meanwhile.
        schedule(wait);
        return;
      }
      sendPingOnce(sessionID).then(outcome => {
        if (isStopped) {
          return;
        }
        failures = outcome === 'failed' ? failures + 1 : 0;
        schedule(
          failures > 0 && failures <= MAX_QUICK_RETRIES
            ? RETRY_AFTER_MS
            : CONST.NEARBY.SEND_INTERVAL_MS,
        );
      });
    }, delay);
  };
  schedule(getWaitForNextPing(sessionID));

  return () => {
    isStopped = true;
    sendingFor = undefined;
    clearTimeout(timer);
  };
}

/** Whether something was turned off that the server hasn't heard about yet. */
function hasTurnOffWaiting(): boolean {
  return [
    PersistedRequests.getOngoingRequest(),
    ...PersistedRequests.getAll(),
  ].some(request => request?.command === WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS);
}

/**
 * Turn things on. Only the server's yes counts: the answer carries the new
 * preferences, and rejects like any request. A turn-off still waiting in the
 * queue has to go first, or it would undo this one when it's sent.
 */
async function sendTurnOn(
  change: {enabled: true} | {friends: Record<UserID, true>},
): Promise<void> {
  if (hasTurnOffWaiting()) {
    await waitForQueue();
    if (hasTurnOffWaiting()) {
      throw new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH});
    }
  }
  const deviceId = await getDeviceID();
  // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: nobody's location may start being shared by a request from an hour ago
  await API.makeRequestWithSideEffects(WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS, {
    deviceId,
    ...change,
  });
}

/** Turn nearby friends on, for this device. */
function turnOnNearby(): Promise<void> {
  return sendTurnOn({enabled: true});
}

/** Pick friends. Each still has to pick the user before anything can happen. */
function turnOnNearbyFriends(friendIDs: UserID[]): Promise<void> {
  return sendTurnOn({
    friends: Object.fromEntries(
      friendIDs.map(friendID => [friendID, true] as const),
    ),
  });
}

/**
 * Turn things off: at once here, and through the stored queue on the server.
 * There is no way back on a refusal, on purpose: off means off on this phone
 * whatever the server says.
 */
async function sendTurnOff(
  change: {enabled: false} | {friends: Record<UserID, false>},
  off: OnyxUpdate,
): Promise<void> {
  // Ahead of the write, which waits for the device's id.
  await Onyx.update([off]);
  const deviceId = await getDeviceID();
  API.write(
    WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
    {deviceId, ...change},
    // An app open answered from before the server heard would turn it back on.
    {optimisticData: [off], rebaseData: [off]},
  );
}

/** Turn nearby friends off. The friends picked stay picked. */
function turnOffNearby(): Promise<void> {
  forgetNearby();
  return sendTurnOff(
    {enabled: false},
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.PREFERENCES,
      value: {nearby_enabled: null},
    },
  );
}

/** Stop matching with one friend. They aren't told. */
function turnOffNearbyFriend(friendID: UserID): Promise<void> {
  MatchesStore.removeMatch(friendID);
  return sendTurnOff(
    {friends: {[friendID]: false}},
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.PREFERENCES,
      value: {nearby_friends: {[friendID]: null}},
    },
  );
}

/**
 * "Not now": the match goes away, and nobody hears about it. It leaves the
 * screen at once and comes back if the server doesn't take it; the error is
 * passed on so that the card can say so.
 */
async function dismissNearbyMatch(friendID: UserID): Promise<void> {
  const restore = MatchesStore.answerMatch(friendID);
  const asked = startRequest();
  try {
    const deviceId = await getDeviceID();
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: the match is over within the hour
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH,
      {deviceId, friendId: friendID},
    );
    applyAnswer(response, asked);
  } catch (error) {
    restore();
    throw error;
  }
}

/**
 * The user answered a match by inviting that friend, so its card is done. The
 * invite is what counts; the server only learns not to show the card again.
 */
function finishNearbyMatch(friendID: UserID): void {
  dismissNearbyMatch(friendID).catch(() => {
    // The card comes back and can be put away by hand.
  });
}

/**
 * Ask to join a friend's session. Resolves the same way whether or not the ask
 * reached them, because the server doesn't say.
 */
async function askToJoinNearbyFriend(friendID: UserID): Promise<void> {
  const asked = startRequest();
  const deviceId = await getDeviceID();
  // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: the match is over within the hour
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.ASK_NEARBY_FRIEND,
    {deviceId, friendId: friendID},
  );
  applyAnswer(response, asked);
  MatchesStore.markAsked(friendID);
}

/**
 * Take the user's square off the server while there is still a user to do it
 * as. Call it first thing in sign-out and wait for it last: it runs next to the
 * other steps, and gives up after `SIGN_OUT_WAIT_MS`. Never rejects.
 */
async function clearNearbyBeforeSignOut(isSignedIn: boolean): Promise<void> {
  const isOn =
    isNearbyFriendsEnabled() &&
    preferences?.nearby_enabled === true &&
    !!liveSessionID;
  // Nothing may be sent from here on, whatever the clear comes to.
  forgetNearby();
  if (!isSignedIn || !isOn) {
    return;
  }
  const deviceID = await Device.getDeviceID();
  if (preferences?.nearby_device !== deviceID) {
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    clearOnServer(),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, CONST.NEARBY.SIGN_OUT_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}

export {
  askToJoinNearbyFriend,
  clearNearbyBeforeSignOut,
  dismissNearbyMatch,
  finishNearbyMatch,
  forgetNearby,
  readNearbyMatches,
  startSendingPings,
  turnOffNearby,
  turnOffNearbyFriend,
  turnOnNearby,
  turnOnNearbyFriends,
};
