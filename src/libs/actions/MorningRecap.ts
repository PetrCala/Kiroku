import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import * as ForegroundSync from '@libs/ForegroundSync';
import generatePushID from '@libs/generatePushID';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import Log from '@libs/Log';
import {
  checkRecapDrink,
  createDraft,
  getRecapNight,
  isInUseAgain,
  isRecapKind,
  isRecapNightRunning,
  placeAdded,
  planRecap,
  recapEnd,
  withDrink,
  withDrinksFromOtherTabs,
  withoutDrink,
  withStep,
} from '@libs/MorningRecap';
import type {
  PlacedRecapDrink,
  RecapDrinkCheck,
  RecapNight,
  RecapNow,
  RecapPlan,
  RecapResult,
  RecapSessions,
} from '@libs/MorningRecap';
import * as NetworkStore from '@libs/Network/NetworkStore';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {getSessionEntries} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinksToUnits,
  RecapDoneList,
  RecapDraft,
  RecapDrink,
  RecapEndedNight,
  RecapQuestion,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import * as DS from './DrinkingSession';

/**
 * What the morning recap stores and sends (docs/morning-recap.md, 7 and 8).
 * The rules are in `@libs/MorningRecap`.
 */

/** Why a recap can't be saved right now. */
type RefusalReason = Extract<RecapResult, {status: 'refused'}>['reason'];

type FinishOptions = {
  /** "Save and end the session". Without it the drinks are kept and it goes on. */
  shouldEnd: boolean;

  /**
   * "Finish later": the drinks go into the session, and the recap comes back
   * with all of them. For a way out without `shouldEnd`.
   */
  shouldKeepDraft?: boolean;

  /** The time the recap was opened */
  now: RecapNow;
};

let sessionsByUser: UserDrinkingSessionsList | undefined;

/** The live session as all tabs of a browser share it. For `getSessions` only. */
let liveBuffer: DrinkingSession | undefined;
let drinksToUnits: DrinksToUnits | undefined;
let doneList: RecapDoneList | undefined;

/**
 * The draft as the next tap has to see it. Onyx passes a write around a moment
 * after it's made, and a quick second tap that built on the old value would
 * drop the first one.
 */
let currentDraft: RecapDraft | undefined;

/** What was written here and hasn't come back from Onyx yet, oldest first. */
let draftsOnTheirWay: string[] = [];

/** The saves that are under way, and those that ended their session. */
const writes = new Map<DrinkingSessionId, Promise<RecapResult>>();

/** Tells one draft from another. Onyx may hand back a copy without its empty fields. */
function getFingerprint({
  sessionId,
  step,
  added,
  takenBack,
}: RecapDraft): string {
  return JSON.stringify([sessionId, step, added.map(({id}) => id), takenBack]);
}

/**
 * Settles once the stored values have been read. This module may be loaded only
 * when the recap opens, and a draft that isn't read yet looks like none at all.
 */
const hasLoaded = Promise.all([
  new Promise<void>(resolve => {
    Onyx.connectWithoutView({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: value => {
        sessionsByUser = value ?? undefined;
        resolve();
      },
    });
  }),
  new Promise<void>(resolve => {
    Onyx.connectWithoutView({
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      callback: value => {
        liveBuffer = value ?? undefined;
        resolve();
      },
    });
  }),
  new Promise<void>(resolve => {
    Onyx.connectWithoutView({
      key: ONYXKEYS.PREFERENCES,
      callback: value => {
        drinksToUnits = value?.drinks_to_units;
        resolve();
      },
    });
  }),
  new Promise<void>(resolve => {
    Onyx.connectWithoutView({
      key: ONYXKEYS.MORNING_RECAP_DONE,
      callback: value => {
        doneList = value ?? undefined;
        resolve();
      },
    });
  }),
  new Promise<void>(resolve => {
    Onyx.connectWithoutView({
      key: ONYXKEYS.MORNING_RECAP_DRAFT,
      callback: value => {
        if (!value) {
          currentDraft = undefined;
          resolve();
          return;
        }
        // While something written here is still on its way back, the copy here
        // is the newer one. A draft that wasn't written here comes from another
        // tab, and has to be built on: the next tap would drop its drinks.
        const index = draftsOnTheirWay.indexOf(getFingerprint(value));
        draftsOnTheirWay = draftsOnTheirWay.slice(index + 1);
        if (index < 0 || draftsOnTheirWay.length === 0) {
          currentDraft = value;
        }
        resolve();
      },
    });
  }),
]);

function getUserID(): UserID | undefined {
  return getFirebaseAuth().currentUser?.uid;
}

/**
 * Both copies as they are at this moment. A drink added in another tab a second
 * ago is in neither the live copy here nor, until the server has answered, the
 * stored one. Without it a save would end a session they drink on in.
 */
function getSessions(userID: UserID): RecapSessions {
  return {
    stored: sessionsByUser?.[userID],
    live: withDrinksFromOtherTabs(LiveSessionCache.get(), liveBuffer),
  };
}

function storeDraft(draft: RecapDraft): void {
  if (draft === currentDraft) {
    return;
  }
  currentDraft = draft;
  draftsOnTheirWay.push(getFingerprint(draft));
  Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, draft);
}

/**
 * Start a draft for this session, or go on with the one it has. For when the
 * recap opens.
 */
function openRecapDraft(sessionId: DrinkingSessionId): void {
  hasLoaded.then(() => {
    if (currentDraft?.sessionId === sessionId) {
      return;
    }
    storeDraft(createDraft(sessionId));
  });
}

/**
 * One tap on a chip. The drink gets its final id here. Nothing is added unless
 * the answer is `ok`, however fast the taps come. `unavailable`: there's no
 * recap to add it to, or it's being saved.
 */
function addRecapDrink(
  question: RecapQuestion,
  drink: Pick<RecapDrink, 'key' | 'volume_ml' | 'abv'>,
): RecapDrinkCheck | 'unavailable' {
  const userID = getUserID();
  const night =
    userID && currentDraft
      ? getRecapNight(getSessions(userID), currentDraft.sessionId)
      : undefined;
  if (!night || !currentDraft || writes.has(currentDraft.sessionId)) {
    return 'unavailable';
  }
  const check = checkRecapDrink(night, currentDraft, drink.key, drinksToUnits);
  if (check === 'ok') {
    storeDraft(
      withDrink(currentDraft, {...drink, id: generatePushID(), question}),
    );
  }
  return check;
}

/** Take an added drink back. Too late once the recap is being saved. */
function takeBackRecapDrink(id: SessionEntryId): void {
  if (!currentDraft || writes.has(currentDraft.sessionId)) {
    return;
  }
  storeDraft(withoutDrink(currentDraft, id));
}

/** Remember where the user is. */
function setRecapStep(step: number): void {
  if (!currentDraft || currentDraft.step === step) {
    return;
  }
  storeDraft(withStep(currentDraft, step));
}

/**
 * Forget the draft without writing anything. For a session that turned out not
 * to be running, once the user has read that.
 */
function discardRecapDraft(): void {
  currentDraft = undefined;
  Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, null);
}

/** The bar on Home has been seen, tapped or timed out. */
function clearRecapEndedNight(): void {
  Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, null);
}

/**
 * Why the app wouldn't take these drinks, or `undefined` when it would. Asked
 * for all of them before the first is added, so that a refusal leaves the
 * session as it was.
 */
function getRefusal(
  night: RecapNight,
  draft: RecapDraft,
  drinks: PlacedRecapDrink[],
): RefusalReason | undefined {
  if (drinks.length === 0) {
    return undefined;
  }
  if (!drinksToUnits) {
    return 'unavailable';
  }
  const toAdd = new Set(drinks.map(({id}) => id));
  const counted = {
    added: draft.added.filter(({id}) => !toAdd.has(id)),
    takenBack: draft.takenBack,
  };
  for (const drink of drinks) {
    const check = checkRecapDrink(night, counted, drink.key, drinksToUnits);
    if (check !== 'ok') {
      return check;
    }
    counted.added.push(drink);
  }
  return undefined;
}

/** Mark the session as done, forget the draft, and leave a note for Home. */
function settleRecap(
  sessionId: DrinkingSessionId,
  now: Timestamp,
  ended?: RecapEndedNight,
): Promise<void> {
  const outdated = Object.entries(doneList ?? {})
    .filter(([, doneAt]) => now - doneAt > CONST.MORNING_RECAP.KEEP_DONE)
    .map(([id]) => [id, null] as const);
  const updates: OnyxUpdate[] = [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.MORNING_RECAP_DONE,
      value: {...Object.fromEntries(outdated), [sessionId]: now},
    },
  ];
  if (currentDraft?.sessionId === sessionId) {
    currentDraft = undefined;
    updates.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.MORNING_RECAP_DRAFT,
      value: null,
    });
  }
  if (ended) {
    updates.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.MORNING_RECAP_ENDED,
      value: ended,
    });
  }
  return Onyx.update(updates);
}

/**
 * Settles once the stored live session has these drinks, marked as removed where
 * they were removed here, or holds another session or none. One that another tab
 * has removed is as good as there: waiting for it to come back would never end.
 *
 * A drink is merged into it a moment after it's added, while the save empties
 * it at once. Without the wait the merge came second, and left a live session
 * of nothing but these drinks behind.
 */
function waitForStoredDrinks(
  sessionId: DrinkingSessionId,
  entryIds: SessionEntryId[],
): Promise<void> {
  const expected = LiveSessionCache.get()?.entries;
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      callback: value => {
        const isWaiting =
          value?.id === sessionId &&
          entryIds.some(id => {
            const entry = value.entries?.[id];
            return !entry || (!!expected?.[id]?.deleted && !entry.deleted);
          });
        if (isWaiting) {
          return;
        }
        Onyx.disconnect(connection);
        resolve();
      },
    });
  });
}

/**
 * Whether the app has heard from the server since it came to the front, waiting
 * a moment for that. What the phone holds can be hours old until then
 * (`ForegroundSync`).
 *
 * The time is counted once. Going to the background and coming back starts the
 * question over, but doesn't give it more time.
 */
function waitForServer(): Promise<boolean> {
  if (ForegroundSync.hasSyncedSinceCameToFront()) {
    return Promise.resolve(true);
  }
  if (NetworkStore.isOffline()) {
    return Promise.resolve(false);
  }
  // The question may be waiting in a queue that has given up for now.
  SequentialQueue.flush();
  return new Promise(resolve => {
    const unsubscribe = ForegroundSync.subscribe(() => {
      if (!ForegroundSync.hasSyncedSinceCameToFront()) {
        return;
      }
      finish(true);
    });
    const timer = setTimeout(
      () => finish(false),
      CONST.MORNING_RECAP.SYNC_WAIT,
    );
    function finish(hasAnswer: boolean) {
      clearTimeout(timer);
      unsubscribe();
      resolve(hasAnswer);
    }
  });
}

/** What there is to write, by what the phone holds at this moment. */
type RecapWork = {
  userID: UserID;
  draft: RecapDraft;
  night: RecapNight;
  plan: RecapPlan;

  /** Added drinks that aren't in the session yet */
  missing: PlacedRecapDrink[];

  /** Drinks that got into the session, were then taken back and are still in it */
  toRemove: SessionEntries;
};

/** Look at the session and the draft, or say why nothing can be written. */
function readRecap(
  shownDraft: RecapDraft,
  now: RecapNow,
): RecapWork | RecapResult {
  const {sessionId} = shownDraft;
  // A tap right before this one may not be in the draft the screen has drawn.
  const draft =
    currentDraft?.sessionId === sessionId ? currentDraft : shownDraft;
  const userID = getUserID();
  // Without ops the save writes the session whole, and could put back a name
  // or lose a drink changed on another device.
  if (!userID || !FeatureFlags.isEnabled('SESSION_OPS')) {
    return {status: 'refused', reason: 'unavailable'};
  }
  const sessions = getSessions(userID);
  const stored = sessions.stored?.[sessionId];
  // One that was shared meanwhile is its host's to end, and one that was joined
  // with others' can hold drinks the user never had.
  if (
    !stored ||
    !isRecapKind(stored) ||
    !isRecapNightRunning(sessions, sessionId)
  ) {
    return {status: 'not-running', canOpen: !!stored};
  }
  const night = getRecapNight(sessions, sessionId);
  const plan = night && planRecap(night, draft);
  if (!plan) {
    return {status: 'refused', reason: 'unavailable'};
  }

  // An earlier try may have got some of them into the session already. The
  // phone would count one added again a second time, and refuse it near the
  // limit.
  const missing = placeAdded(plan, draft.added, now).filter(
    ({id}) => !night.entries?.[id],
  );
  const refusal = getRefusal(night, draft, missing);
  if (refusal) {
    return {status: 'refused', reason: refusal};
  }
  const toRemove: SessionEntries = {};
  draft.takenBack.forEach(id => {
    const entry = sessions.live?.entries?.[id];
    if (entry && !entry.deleted) {
      toRemove[id] = entry;
    }
  });
  return {userID, draft, night, plan, missing, toRemove};
}

async function writeRecap(
  shownDraft: RecapDraft,
  {shouldEnd, shouldKeepDraft = false, now}: FinishOptions,
): Promise<RecapResult> {
  await hasLoaded;
  const {sessionId} = shownDraft;
  // A session they drink on in isn't over, whatever was tapped. "Save" is then
  // the same as "Finish later".
  const isToEnd = ({night, draft}: Pick<RecapWork, 'night' | 'draft'>) =>
    shouldEnd && !isInUseAgain(night, now, draft);
  let work = readRecap(shownDraft, now);
  if (!('status' in work) && isToEnd(work)) {
    // The server takes a second end for a session that has one. An end from a
    // phone that hasn't heard yet would replace the right one.
    const hasAnswer = await waitForServer();
    work = readRecap(shownDraft, now);
    if (!hasAnswer && !('status' in work) && isToEnd(work)) {
      return {status: 'refused', reason: 'unconfirmed'};
    }
  }
  if ('status' in work) {
    return work;
  }

  const {userID, draft, plan, missing, toRemove} = work;
  // Whether something changed on this device is still on its way, maybe the
  // start. Asked before the recap's own drinks join the queue.
  const hasChangesOnTheWay = DS.hasPendingSessionWrite(sessionId);
  Object.entries(toRemove).forEach(([id, entry]) => {
    // A removal goes by this tab's copy, which lacks a drink that the recap in
    // another tab put in.
    LiveSessionCache.patch(sessionId, {entries: {[id]: entry}});
    DS.removeSessionEntry(sessionId, id);
  });
  for (const {id, ts, key, volume_ml: volumeMl, abv} of missing) {
    const added = DS.addSessionEntry(sessionId, {
      entryId: id,
      ts,
      drinkKey: key,
      volume_ml: volumeMl,
      abv,
      drinksToUnits,
    });
    if (!added) {
      Log.warn('[MorningRecap] A drink was refused, the session goes on', {
        sessionId,
      });
      return {status: 'refused', reason: 'unavailable'};
    }
  }
  if (!isToEnd(work)) {
    if (!shouldEnd && !shouldKeepDraft) {
      await settleRecap(sessionId, now.time);
    }
    return {status: 'left'};
  }

  const {live: liveWithDrinks} = getSessions(userID);
  await waitForStoredDrinks(sessionId, [
    ...Object.keys(toRemove),
    ...missing.map(({id}) => id),
  ]);
  // The app may have been put away during that wait, for hours. As a rule this
  // is answered at once.
  const isCurrent = await waitForServer();
  // Read again, with the drinks that were just added. The live copy alone
  // could lack one from another device, and what is saved replaces the stored
  // copy. Should the live copy be gone by now, the one from before the wait
  // still has the drinks.
  const latest = getSessions(userID);
  const complete = getRecapNight(
    {
      stored: latest.stored,
      live: latest.live?.id === sessionId ? latest.live : liveWithDrinks,
    },
    sessionId,
  );
  if (!complete) {
    // Deleted elsewhere within that moment. Saving would bring it back.
    return {status: 'not-running', canOpen: false};
  }
  if (complete.ongoing !== true || !isRecapKind(complete)) {
    // Ended elsewhere, shared or joined within that moment. The end it got
    // stands, and the drinks stay in it.
    return {status: 'not-running', canOpen: true};
  }
  if (!isToEnd({night: complete, draft})) {
    return {status: 'left'};
  }
  if (!isCurrent) {
    return {status: 'refused', reason: 'unconfirmed'};
  }
  // The save sends the start along. The live copy, which the recap goes by,
  // never hears of one moved on another device. Once everything from here has
  // been answered, the stored copy has the right one.
  const storedStart = latest.stored?.[sessionId]?.start_time;
  const night: RecapNight = {
    ...complete,
    start_time:
      hasChangesOnTheWay || storedStart === undefined
        ? complete.start_time
        : storedStart,
  };
  const fromRecap = new Set(draft.added.map(({id}) => id));
  const end = recapEnd(
    planRecap(night, draft) ?? plan,
    getSessionEntries(night).filter(({id}) => fromRecap.has(id)),
  );
  const session: DrinkingSession = {
    ...night,
    ongoing: false,
    end_time: end.ts,
  };
  delete session.id;
  await DS.saveDrinkingSessionData(
    userID,
    session,
    sessionId,
    ONYXKEYS.ONGOING_SESSION_DATA,
    true,
  );
  await settleRecap(sessionId, now.time, {
    sessionId,
    end_time: end.ts,
    isAbout: end.isAbout,
    saved_at: Date.now(),
  });
  return {status: 'ended', end};
}

/**
 * The only thing in the recap that writes to the session
 * (docs/morning-recap.md, 7). With `shouldEnd` it's "Save and end the session",
 * without it the cross: the drinks are kept and the session goes on.
 *
 * A session is only ended once the app has heard from the server since it came
 * to the front, so that may take a few seconds. The cross never waits for it.
 * One they drink on in isn't ended: the answer is `left`, with the drinks in it
 * and the draft kept for later.
 *
 * `now` is the one the times on screen were worked out with, so that what is
 * saved is what was shown.
 *
 * Safe to call twice, also after the app was closed halfway through. A second
 * tap gets the answer of the first.
 */
function finishRecap(
  draft: RecapDraft,
  options: FinishOptions,
): Promise<RecapResult> {
  const {sessionId} = draft;
  const earlier = writes.get(sessionId);
  if (earlier) {
    return earlier;
  }
  const result = writeRecap(draft, options);
  writes.set(sessionId, result);
  result.then(
    ({status}) => {
      if (status !== 'ended') {
        writes.delete(sessionId);
      }
    },
    () => writes.delete(sessionId),
  );
  return result;
}

export {
  addRecapDrink,
  clearRecapEndedNight,
  discardRecapDraft,
  finishRecap,
  openRecapDraft,
  setRecapStep,
  takeBackRecapDrink,
};
