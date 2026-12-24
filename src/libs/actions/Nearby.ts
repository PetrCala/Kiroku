import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import HttpUtils from '@libs/HttpUtils';
import type {NearbyCell} from '@libs/Nearby/cell';
import {loadDeviceHash} from '@libs/Nearby/deviceHash';
import getNearbyCell from '@libs/Nearby/getNearbyCell';
import type {NearbyCellReading} from '@libs/Nearby/getNearbyCell';
import isNearbyFriendsEnabled from '@libs/Nearby/isNearbyFriendsEnabled';
import {setLocationProblem} from '@libs/Nearby/locationProblem';
import type {LocationProblem} from '@libs/Nearby/locationProblem';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import otherTabs from '@libs/Nearby/otherTabs';
import {
  isTurnedOnElsewhere,
  isTurnedOnHere,
  isTurnOffOwed,
  withoutOwedTurnOffs,
} from '@libs/Nearby/rules';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {subscribeToLocationAnswers} from '@libs/Permissions/browserLocationGrant';
import getLocationAccess from '@libs/Permissions/getLocationAccess';
import Visibility from '@libs/Visibility';
import * as Device from '@userActions/Device';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  NearbyMatches,
  NearbyOwedTurnOff,
  NearbyOwedTurnOffs,
  Preferences,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Response from '@src/types/onyx/Response';

/**
 * Nearby friends (docs/nearby-join.md), backed by kiroku-api `/v1/nearby/*`.
 *
 * Everything here is a direct request except turning things off. A square, or an
 * answer to a match, that sat in the stored queue and went out an hour later
 * would be wrong. Turning off is the other way round: it holds on this phone at
 * once, offline too, and the queue tells the server when it can. Until the
 * server has confirmed it stays noted as owed (`NEARBY_OWED_TURN_OFFS`), which
 * outlives the queue: sign-out empties that.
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
 * - `unknown`: the browser won't say whether it gives the position. Worth a try
 *   as soon as it does.
 */
type PingOutcome = 'sent' | 'failed' | 'skipped' | 'unknown';

/** As the server last sent them. What counts is `getPreferences`. */
let serverPreferences: Preferences | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.PREFERENCES,
  callback: value => {
    serverPreferences = value;
  },
});

let owedTurnOffs: NearbyOwedTurnOffs = {};
const owedListeners = new Set<() => void>();
Onyx.connectWithoutView({
  key: ONYXKEYS.NEARBY_OWED_TURN_OFFS,
  callback: value => {
    const before = owedTurnOffs;
    owedTurnOffs = value ?? {};
    answerConfirmedTurnOffs(before);
    owedListeners.forEach(listener => listener());
  },
});

/** Turn-offs noted as owed whose request isn't in the queue yet. */
let turnOffsUnderWay = 0;

let liveSessionID: DrinkingSessionId | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.ONGOING_SESSION_DATA,
  callback: value => {
    liveSessionID = value?.ongoing ? value.id : undefined;
  },
});

/** The session the server refused to start. No square goes out for it. */
let refusedSessionID: DrinkingSessionId | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.REFUSED_LIVE_SESSION,
  callback: value => {
    refusedSessionID = value ?? undefined;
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

/**
 * When the last square sent stops matching, as far as this run of the app
 * knows. Apart from `lastSent`, because a square whose answer was lost counts
 * too, and because joining somebody's session takes the square along. Ending a
 * session deletes it, but the phone can't tell the two apart in time, and then
 * it's better to say for a while too long that this is on.
 */
let matchesUntil = 0;

/** The session `startSendingPings` is running for. */
let sendingFor: DrinkingSessionId | undefined;

/** A ping's request, from when it goes out until it's answered. */
let pingRequest: Promise<unknown> | undefined;

/** The ping being worked out or sent, so that two callers share one. */
let pingInFlight:
  {sessionID: DrinkingSessionId; promise: Promise<PingOutcome>} | undefined;

/** `/clear` goes out once each time the system permission is found missing. */
let hasClearedForPermission = false;

otherTabs.onPingInOtherTab(ping => {
  if (ping.sessionID !== liveSessionID) {
    return;
  }
  lastSent = ping;
  matchesUntil = ping.sentAt + CONST.NEARBY.MATCH_WINDOW_MS;
});

/**
 * The server has just heard about these friends being switched off. It may have
 * matched the user with one of them until this moment, and a list from before
 * may still be on its way. A match from after this can only mean that they were
 * switched on again.
 */
function answerConfirmedTurnOffs(before: NearbyOwedTurnOffs): void {
  Object.entries(before).forEach(([userID, owed]) =>
    Object.keys(owed?.friends ?? {})
      .filter(friendID => !owedTurnOffs[userID]?.friends?.[friendID])
      .forEach(friendID => MatchesStore.answerMatch(friendID)),
  );
}

/** What the signed-in user turned off and the server hasn't confirmed. */
function getOwed(): NearbyOwedTurnOff | undefined {
  const userID = getFirebaseAuth().currentUser?.uid;
  return userID ? owedTurnOffs[userID] : undefined;
}

/** The preferences as they count here: what is owed is off already. */
function getPreferences(): Preferences | undefined {
  return withoutOwedTurnOffs(serverPreferences, getOwed());
}

/** Wait for something, but not for longer than this. Never rejects. */
async function waitAtMost(ms: number, work: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    work.catch(() => undefined),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, ms);
    }),
  ]);
  clearTimeout(timer);
}

/** This device's id. Every nearby request needs one. */
async function getDeviceID(): Promise<string> {
  const deviceID = await Device.getDeviceID();
  if (!deviceID) {
    throw new Error('This device has no id yet');
  }
  return deviceID;
}

/**
 * An answer's matches without the friends the user has switched off and the
 * server still has on, however new the match is. Not without everybody who isn't
 * picked: a friend who ended the friendship and came back isn't, and that must
 * not take their card away (`useNearbyMatches`).
 */
function withoutOwedFriends(matches: NearbyMatches): NearbyMatches {
  const owed = getOwed()?.friends;
  return Object.fromEntries(
    Object.entries(matches).filter(([friendID]) => !owed?.[friendID]),
  );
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
  MatchesStore.setMatches(withoutOwedFriends(response.nearbyMatches));
  dismissAnswered();
}

function startRequest(): {period: number; number: number} {
  requestNumber += 1;
  return {period, number: requestNumber};
}

/**
 * Forget the matches, the last square and everything still on its way. For a
 * session that ended or became another one.
 */
function forgetNearbySession(): void {
  period += 1;
  // A timer that is due any moment must find nothing to send for.
  sendingFor = undefined;
  lastSent = undefined;
  pingInFlight = undefined;
  setLocationProblem(undefined);
  MatchesStore.clearMatches();
}

/** The same for good: turning this off, and sign-out. */
function forgetNearby(): void {
  forgetNearbySession();
  matchesUntil = 0;
}

/**
 * Whether the server won't have this device: turned off or taken over by
 * another one, or switched off for everybody. Nobody can be nearby then.
 */
function isRefusal(error: unknown): boolean {
  return (
    error instanceof HttpsError &&
    Number(error.status) === CONST.HTTP_STATUS.FORBIDDEN
  );
}

/**
 * Whether the server won't take a square from this session: it isn't there, has
 * ended or is private. This device hears about that another way.
 */
function isSessionRefusal(error: unknown): boolean {
  return (
    error instanceof HttpsError &&
    error.data?.code === CONST.NEARBY.SESSION_NOT_LIVE_CODE
  );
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
    const deviceHash = await loadDeviceHash();
    if (!isTurnedOnHere(getPreferences(), deviceHash)) {
      return;
    }
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- the answer goes to memory, not Onyx, and only if it's still wanted by then
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_NEARBY_MATCHES,
      {deviceId},
    );
    applyAnswer(response, asked);
  } catch (error) {
    // After any other failure the next ping brings them.
    if (isRefusal(error)) {
      applyAnswer({nearbyMatches: {}}, asked);
    }
  }
}

/** Delete the user's square and cards on the server. Never rejects. */
async function clearOnServer(): Promise<void> {
  const matchedUntil = matchesUntil;
  try {
    const deviceId = await getDeviceID();
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: it's for right now, and sign-out empties the queue
    await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.CLEAR_NEARBY,
      {deviceId},
    );
    if (matchesUntil === matchedUntil) {
      // Not when another square went out meanwhile.
      matchesUntil = 0;
    }
  } catch {
    // A square matches nobody after half an hour, and goes by itself later.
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
function waitForQueue(): Promise<void> {
  SequentialQueue.flush();
  return waitAtMost(QUEUE_TIMEOUT_MS, SequentialQueue.waitForIdle());
}

/**
 * What a reading says is wrong, for the user to see. Nothing yet while the
 * square before it can still match: friends may be told about the user until
 * then, and Home has to go on saying so.
 */
function getProblemWith(
  status: NearbyCellReading['status'],
): LocationProblem | undefined {
  const matchesFor = matchesUntil - Date.now();
  // More than the whole window is left only if the clock was moved back.
  const canStillMatch =
    matchesFor > 0 && matchesFor <= CONST.NEARBY.MATCH_WINDOW_MS;
  return status === 'ok' || canStillMatch ? undefined : status;
}

async function sendPing(sessionID: DrinkingSessionId): Promise<PingOutcome> {
  const startedIn = period;
  // Turned off, made private, another session, another user, the app left the
  // screen, or the server refused the session's start, which this may have been
  // waiting for: a square read for what was true a moment ago must not go out.
  const isStillWanted = () =>
    startedIn === period &&
    sendingFor === sessionID &&
    liveSessionID === sessionID &&
    refusedSessionID !== sessionID &&
    Visibility.isVisible();

  const access = await getLocationAccess();
  if (!isStillWanted()) {
    return 'skipped';
  }
  if (access === 'unknown') {
    // Not a no, so nothing is deleted. Reading the position would settle it, but
    // that may show a prompt nobody asked for.
    return 'unknown';
  }
  if (access === 'none') {
    if (!hasClearedForPermission) {
      hasClearedForPermission = true;
      MatchesStore.setMatches({});
      clearOnServer();
    }
    return 'skipped';
  }
  hasClearedForPermission = false;
  if (access === 'approximate') {
    return 'skipped';
  }

  try {
    // A friend turned off may still be on at the server, and this square would
    // be matched with theirs.
    if (!(await settleOwedTurnOffs())) {
      return 'failed';
    }
    if (!(await waitForSessionToReachServer(sessionID))) {
      return 'failed';
    }
    if (!isStillWanted()) {
      return 'skipped';
    }
    const reading = await getNearbyCell(lastSent?.cell);
    const deviceId = await getDeviceID();
    const deviceHash = await loadDeviceHash();
    if (!isStillWanted()) {
      return 'skipped';
    }
    setLocationProblem(getProblemWith(reading.status));
    if (
      reading.status !== 'ok' ||
      !isTurnedOnHere(getPreferences(), deviceHash)
    ) {
      return 'skipped';
    }

    const asked = startRequest();
    const {cell} = reading;
    // From here on it may get there, whatever comes back.
    matchesUntil = Date.now() + CONST.NEARBY.MATCH_WINDOW_MS;
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: a square sent late is wrong
    const request = API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING,
      {deviceId, sessionId: sessionID, cell},
    );
    pingRequest = request;
    const response = await request.finally(() => {
      if (pingRequest === request) {
        pingRequest = undefined;
      }
    });
    if (startedIn === period) {
      lastSent = {sessionID, sentAt: Date.now(), cell};
      otherTabs.tellOtherTabs(lastSent);
    }
    applyAnswer(response, asked);
    return 'sent';
  } catch (error) {
    if (isRefusal(error) || isSessionRefusal(error)) {
      // Trying again soon won't help.
      if (startedIn === period) {
        MatchesStore.setMatches({});
        matchesUntil = 0;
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
  const now = Date.now();
  if (lastSent.sentAt > now) {
    // The clock was moved back. Count from here, or the next one would wait
    // until the clock catches up.
    lastSent = {...lastSent, sentAt: now};
  }
  return Math.max(0, lastSent.sentAt + CONST.NEARBY.SEND_INTERVAL_MS - now);
}

/**
 * Send the phone's square now and every five minutes from then on, until the
 * returned function is called. Starting again within the five minutes waits out
 * the rest of them, so leaving the app and coming back sends nothing extra.
 *
 * Each square is one reading of the position. Nothing watches it in between. In
 * a browser that won't say whether it gives one, the first square goes out when
 * something else on the page has asked for it and got an answer.
 */
function startSendingPings(sessionID: DrinkingSessionId): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;
  let failures = 0;
  let isWaitingForBrowser = false;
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
        isWaitingForBrowser = outcome === 'unknown';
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

  // Each square reads the position too, so this must act only on the answer it
  // waited for.
  const stopListening = subscribeToLocationAnswers(() => {
    if (!isWaitingForBrowser) {
      return;
    }
    isWaitingForBrowser = false;
    clearTimeout(timer);
    schedule(getWaitForNextPing(sessionID));
  });

  return () => {
    isStopped = true;
    sendingFor = undefined;
    clearTimeout(timer);
    stopListening();
  };
}

/** Whether a turn-off is in the stored queue. */
function isTurnOffQueued(): boolean {
  return [
    PersistedRequests.getOngoingRequest(),
    ...PersistedRequests.getAll(),
  ].some(request => request?.command === WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS);
}

/** The same friends, each with this value. */
function withEveryFriend<TValue>(
  friends: Record<UserID, true>,
  value: TValue,
): Record<UserID, TValue> {
  return Object.fromEntries(
    Object.keys(friends).map(friendID => [friendID, value] as const),
  );
}

/** Note what is owed by the signed-in user, or that it no longer is. */
function getOwedUpdate(
  userID: UserID,
  owed: {
    everything?: true | null;
    friends?: Record<UserID, true | null>;
  },
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.NEARBY_OWED_TURN_OFFS,
    value: {[userID]: owed},
  };
}

/** The same note with every entry taken back, for when the server confirms. */
function getSettledUpdate(userID: UserID, owed: NearbyOwedTurnOff): OnyxUpdate {
  return getOwedUpdate(userID, {
    ...(owed.everything ? {everything: null} : {}),
    ...(owed.friends ? {friends: withEveryFriend(owed.friends, null)} : {}),
  });
}

/** The user's preferences with what is owed off. */
function getOffUpdate(owed: NearbyOwedTurnOff): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.PREFERENCES,
    value: {
      ...(owed.everything ? {nearby_enabled: null} : {}),
      ...(owed.friends
        ? {nearby_friends: withEveryFriend(owed.friends, null)}
        : {}),
    },
  };
}

/** Put what is off in the stored queue. The note goes when it's confirmed. */
async function queueTurnOff(
  userID: UserID | undefined,
  owed: NearbyOwedTurnOff,
): Promise<void> {
  const deviceId = await getDeviceID();
  const off = getOffUpdate(owed);
  API.write(
    WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
    {
      deviceId,
      ...(owed.everything ? {enabled: false} : {}),
      ...(owed.friends ? {friends: withEveryFriend(owed.friends, false)} : {}),
    },
    {
      optimisticData: [off],
      // An app open answered from before the server heard would turn it back on.
      rebaseData: [off],
      successData: userID ? [getSettledUpdate(userID, owed)] : [],
    },
  );
}

/**
 * Send again what was turned off and never confirmed. The usual reason is that
 * it was turned off without a connection and the user signed out, which emptied
 * the queue. Does nothing while the request for it is still there.
 */
async function sendOwedTurnOffs(): Promise<void> {
  const userID = getFirebaseAuth().currentUser?.uid;
  const owed = getOwed();
  if (
    !userID ||
    !owed ||
    !isTurnOffOwed(owed) ||
    turnOffsUnderWay > 0 ||
    isTurnOffQueued()
  ) {
    return;
  }
  turnOffsUnderWay += 1;
  try {
    const deviceHash = await loadDeviceHash();
    if (owed.everything && isTurnedOnElsewhere(serverPreferences, deviceHash)) {
      // The user has turned it on for another device since. That one isn't what
      // they turned off here, and it's off here either way.
      await Onyx.update([getOwedUpdate(userID, {everything: null})]);
      if (owed.friends) {
        await queueTurnOff(userID, {friends: owed.friends});
      }
      return;
    }
    await queueTurnOff(userID, owed);
  } catch {
    // Still noted, so the next try comes with the next launch or square.
  } finally {
    turnOffsUnderWay -= 1;
  }
}

/** Resolves to whether the server has confirmed everything turned off. */
async function settleOwedTurnOffs(): Promise<boolean> {
  if (!isTurnOffOwed(getOwed()) && !isTurnOffQueued()) {
    return true;
  }
  await sendOwedTurnOffs();
  SequentialQueue.flush();
  // The queue being empty isn't enough: the note goes with the answer.
  let stopListening = () => {};
  const confirmed = new Promise<void>(resolve => {
    const check = () => {
      if (!isTurnOffOwed(getOwed())) {
        resolve();
      }
    };
    owedListeners.add(check);
    stopListening = () => owedListeners.delete(check);
    check();
  });
  await waitAtMost(QUEUE_TIMEOUT_MS, confirmed);
  stopListening();
  if (isTurnOffQueued()) {
    // The same thing sent twice. It must not land after a turn-on.
    await waitForQueue();
  }
  return !isTurnOffOwed(getOwed()) && !isTurnOffQueued();
}

/**
 * Turn things on. Only the server's yes counts: the answer carries the new
 * preferences, and rejects like any request. A turn-off the server hasn't
 * confirmed has to go first, or it would undo this one when it's sent.
 */
async function sendTurnOn(
  change: {enabled: true} | {friends: Record<UserID, true>},
): Promise<void> {
  if (!(await settleOwedTurnOffs())) {
    throw new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH});
  }
  const deviceId = await getDeviceID();
  // The answer names this device by its hash. With that here already, the
  // switch goes on with the answer. Without it, it would be on at the server
  // and never here.
  if (!(await loadDeviceHash())) {
    throw new Error('This device cannot be told from others');
  }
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
async function sendTurnOff(owed: NearbyOwedTurnOff): Promise<void> {
  const userID = getFirebaseAuth().currentUser?.uid;
  turnOffsUnderWay += 1;
  try {
    // Ahead of the write, which waits for the device's id.
    await Onyx.update([
      ...(userID ? [getOwedUpdate(userID, owed)] : []),
      getOffUpdate(owed),
    ]);
    await queueTurnOff(userID, owed);
  } finally {
    turnOffsUnderWay -= 1;
  }
}

/** Turn nearby friends off. The friends picked stay picked. */
function turnOffNearby(): Promise<void> {
  forgetNearby();
  return sendTurnOff({everything: true});
}

/**
 * Stop matching with one friend. They aren't told. Their card goes at once,
 * without a connection too, and stays away unless they're switched on again and
 * then found.
 */
function turnOffNearbyFriend(friendID: UserID): Promise<void> {
  MatchesStore.answerMatch(friendID);
  return sendTurnOff({friends: {[friendID]: true}});
}

/** Tell the server to put the user's own card away. Nobody else hears of it. */
async function sendDismissal(friendID: UserID): Promise<void> {
  const asked = startRequest();
  const forgetDismissal = MatchesStore.noteDismissal(friendID);
  try {
    const deviceId = await getDeviceID();
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- must not wait in the stored queue: the match is over within the hour
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH,
      {deviceId, friendId: friendID},
    );
    applyAnswer(response, asked);
  } catch (error) {
    forgetDismissal();
    throw error;
  }
}

/**
 * Put the matches away on the server that it still lists and the user is done
 * with. They're hidden here either way, but only until the app is closed: what
 * the user did is kept in memory. One that doesn't get through goes out again
 * with the next list.
 */
function dismissAnswered(): void {
  MatchesStore.getFriendsToDismiss().forEach(friendID => {
    sendDismissal(friendID).catch(() => undefined);
  });
}

/**
 * "Not now": the match goes away, and nobody hears about it. It leaves the
 * screen at once and comes back if the server doesn't take it; the error is
 * passed on so that the card can say so.
 */
async function dismissNearbyMatch(friendID: UserID): Promise<void> {
  const answer = MatchesStore.startAnswer(friendID);
  try {
    await sendDismissal(friendID);
  } catch (error) {
    answer.takeBack();
    throw error;
  }
  answer.confirm();
}

/**
 * Finish a match that the user has answered with a session invite: they invited
 * the friend, or joined the session the friend had invited them to. The server
 * doesn't put the card away by itself, so without this the next square would
 * bring it back. The match may not be here yet, and is finished then as well.
 */
function finishNearbyMatch(friendID: UserID): void {
  MatchesStore.answerMatch(friendID);
  dismissAnswered();
}

/**
 * Send the user's answer to a friend's session invite, which finishes the match
 * with that friend as well, also one that isn't here yet. An invite that is
 * still waiting only hides the match: the friend can take it back, and the match
 * must be there again then.
 *
 * The match goes ahead of the request, because the request's answer takes the
 * invite away and the card would be back for a moment. If the request fails,
 * nothing was answered and the match is back behind the invite, unless
 * `isAnswered` says that the error comes to the same as an answer.
 */
async function answerInviteFrom<TResult>(
  inviterID: UserID | undefined,
  sendAnswer: () => Promise<TResult>,
  isAnswered: (error: unknown) => boolean = () => false,
): Promise<TResult> {
  if (!inviterID) {
    return sendAnswer();
  }
  const answer = MatchesStore.startAnswer(inviterID);
  const finish = () => {
    answer.confirm();
    dismissAnswered();
  };
  try {
    const result = await sendAnswer();
    finish();
    return result;
  } catch (error) {
    if (isAnswered(error)) {
      finish();
    } else {
      answer.takeBack();
    }
    throw error;
  }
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

/** Leave nothing about this user in the note, for example with the account. */
function forgetOwedTurnOffs(userID: UserID): void {
  Onyx.merge(ONYXKEYS.NEARBY_OWED_TURN_OFFS, {[userID]: null});
}

/**
 * Take the user's square off the server while there is still a user to do it
 * as. Call it first thing in sign-out and wait for it last: it runs next to the
 * other steps, and gives up after `SIGN_OUT_WAIT_MS`. Never rejects.
 */
async function clearNearbyBeforeSignOut(isSignedIn: boolean): Promise<void> {
  // A turn-off the server hasn't heard about left the square there.
  const mayHaveSquare =
    isNearbyFriendsEnabled() &&
    !!liveSessionID &&
    (serverPreferences?.nearby_enabled === true || !!getOwed()?.everything);
  const preferencesThen = serverPreferences;
  const pingOnItsWay = pingRequest;
  const userID = getFirebaseAuth().currentUser?.uid;
  if (userID && owedTurnOffs[userID] && !isTurnOffOwed(getOwed())) {
    // Everything was confirmed. Only an open note outlives sign-out.
    forgetOwedTurnOffs(userID);
  }
  // Nothing may be sent from here on, whatever the clear comes to.
  forgetNearby();
  if (!isSignedIn || !mayHaveSquare) {
    return;
  }
  const clear = async () => {
    if (isTurnedOnElsewhere(preferencesThen, await loadDeviceHash())) {
      // The square there is belongs to that device.
      return;
    }
    if (pingOnItsWay) {
      // One that lands after the clear would put the square back.
      await waitAtMost(CONST.NEARBY.SIGN_OUT_PING_WAIT_MS, pingOnItsWay);
      HttpUtils.cancelRequests(SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING);
    }
    await clearOnServer();
  };
  await waitAtMost(CONST.NEARBY.SIGN_OUT_WAIT_MS, clear());
}

export {
  answerInviteFrom,
  askToJoinNearbyFriend,
  clearNearbyBeforeSignOut,
  dismissNearbyMatch,
  finishNearbyMatch,
  forgetNearby,
  forgetNearbySession,
  forgetOwedTurnOffs,
  readNearbyMatches,
  sendOwedTurnOffs,
  startSendingPings,
  turnOffNearby,
  turnOffNearbyFriend,
  turnOnNearby,
  turnOnNearbyFriends,
};
