import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {withDayShown, withUse} from '@libs/FriendSuggestionsPacing';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FriendSuggestion, FriendSuggestionsPacing} from '@src/types/onyx';
import type {
  DateString,
  Errors,
  Timestamp,
  UserID,
} from '@src/types/onyx/OnyxCommon';
import * as Friends from './Friends';

const {READ_RETRY_INTERVAL, SNOOZE_DAYS} = CONST.FRIEND_SUGGESTIONS;
const DAY = 24 * 60 * 60 * 1000;

/** The last time this launch asked who to suggest, and what became of it. */
let lastRead:
  | {userID: UserID; at: Timestamp; state: 'out' | 'answered' | 'failed'}
  | undefined;

// The server answered 404: it's one from before the suggestions, which has
// nobody to suggest. Not asked again in this launch.
let isMissingOnServer = false;

type KeptChange = {
  update: OnyxUpdate;

  /** What a refusal of it puts in `PRIVACY_METADATA`. None if it holds anyway */
  refusal?: Errors;
};

// What the user has changed since the last read began. A change still in the
// queue is put back on top of the answer by itself (`rebaseData`). One that got
// to the server before the answer came isn't, and may be missing from it. The
// answer also leaves out whoever was asked meanwhile, and their card is to stay.
let changesSinceRead: KeptChange[] = [];

// The switch in Privacy goes back when the server refuses it, and nothing else
// tells of that. The key of an error belongs to one write.
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope wiring; a refusal comes from the queue, with no React context to hang a useOnyx on
Onyx.connect({
  key: ONYXKEYS.PRIVACY_METADATA,
  callback: metadata => {
    const errors = metadata?.friendSuggestions?.errors ?? {};
    changesSinceRead = changesSinceRead.filter(
      ({refusal = {}}) => !Object.keys(refusal).some(key => key in errors),
    );
  },
});

function getCurrentUserID(): UserID | undefined {
  return getFirebaseAuth().currentUser?.uid ?? undefined;
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof HttpsError &&
    Number(error.status) === CONST.HTTP_STATUS.NOT_FOUND
  );
}

function canRead(userID: UserID, hasAnswer: boolean): boolean {
  if (isMissingOnServer) {
    return false;
  }
  if (lastRead?.userID !== userID) {
    return true;
  }
  if (lastRead.state === 'out') {
    return false;
  }
  // It answered, and the answer has been forgotten since: the user has switched
  // suggestions off and on again.
  if (lastRead.state === 'answered' && !hasAnswer) {
    return true;
  }
  return Math.abs(Date.now() - lastRead.at) >= READ_RETRY_INTERVAL;
}

/**
 * Ask the server who the user may know (docs/friend-suggestions.md, 7). The
 * answer replaces `friendSuggestions` and brings the profiles along. One for
 * somebody who has signed out meanwhile never reaches the store (`HttpUtils`).
 *
 * Whether the day's answer is still to come is the caller's to say. This only
 * keeps the reads apart: one at a time, and not again right after one that
 * failed.
 *
 * @param hasAnswer - whether the device holds an answer, however old
 */
async function readFriendSuggestions(hasAnswer: boolean): Promise<void> {
  const userID = getCurrentUserID();
  if (!userID || !canRead(userID, hasAnswer)) {
    return;
  }
  const read: NonNullable<typeof lastRead> = {
    userID,
    at: Date.now(),
    state: 'out',
  };
  lastRead = read;
  changesSinceRead = [];
  // Behind the writes, like `API.read`: what they change decides the answer.
  await SequentialQueue.waitForIdle();
  if (getCurrentUserID() !== userID) {
    read.state = 'failed';
    return;
  }
  try {
    // Not typed as a `READ`: that swallows the refusal, and with it the status.
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    const response = await API.makeRequestWithSideEffects(
      READ_COMMANDS.OPEN_FRIEND_SUGGESTIONS,
      {},
    );
    read.state = response ? 'answered' : 'failed';
  } catch (error) {
    read.state = 'failed';
    if (!isNotFound(error)) {
      return;
    }
    isMissingOnServer = true;
  }
  if (getCurrentUserID() !== userID) {
    return;
  }
  if (isMissingOnServer) {
    Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, null);
  } else if (changesSinceRead.length > 0) {
    Onyx.update(changesSinceRead.map(({update}) => update));
  }
}

/**
 * To be called with a change of `friendSuggestions` that an answer on its way
 * may not know of.
 *
 * @param refusal - the error its write leaves in `PRIVACY_METADATA` when the
 * server refuses it, for one that is rolled back then
 */
function keepOverAnswer(update: OnyxUpdate, refusal?: Errors) {
  changesSinceRead.push({update, refusal});
}

/**
 * Ask somebody from the row to be friends. Their card stays and says so.
 *
 * @param suggestion - their item, whole: an answer without them takes it away
 */
function askSuggestedPerson(userID: UserID, suggestion: FriendSuggestion) {
  const asked: OnyxUpdate = {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.FRIEND_SUGGESTIONS,
    value: {items: {[userID]: {...suggestion, is_asked: true}}},
  };
  keepOverAnswer(asked);
  // First, or the card would go for a moment: only somebody asked from the row
  // stays in it with a request on its way.
  Onyx.update([asked]);
  Friends.sendFriendRequest(userID);
}

/**
 * "Don't suggest this person", for good. When the server refuses, the card still
 * stays away until the next day's answer: the user has said what they want, and
 * there's nothing they could do about it.
 */
function dismissSuggestedPerson(userID: UserID) {
  const removal: OnyxUpdate = {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.FRIEND_SUGGESTIONS,
    value: {items: {[userID]: null}},
  };
  keepOverAnswer(removal);
  API.write(
    WRITE_COMMANDS.DISMISS_FRIEND_SUGGESTION,
    {userId: userID},
    {optimisticData: [removal], rebaseData: [removal]},
  );
}

/** Hide the row for 30 days. It stays hidden whatever the server says, as above. */
function snoozeFriendSuggestions() {
  const snooze: OnyxUpdate = {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.FRIEND_SUGGESTIONS,
    // The answer has the end as the server counts it.
    value: {items: null, snoozed_until: Date.now() + SNOOZE_DAYS * DAY},
  };
  keepOverAnswer(snooze);
  API.write(
    WRITE_COMMANDS.SNOOZE_FRIEND_SUGGESTIONS,
    {},
    {optimisticData: [snooze], rebaseData: [snooze]},
  );
}

function savePacing(
  next: FriendSuggestionsPacing | undefined,
  previous: FriendSuggestionsPacing | undefined,
) {
  if (!next || next === previous) {
    return;
  }
  Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS_PACING, next);
}

/** The row is on screen. After enough days of that without a use it rests. */
function countSuggestionsShown(
  pacing: FriendSuggestionsPacing | undefined,
  today: DateString,
) {
  savePacing(withDayShown(pacing, today), pacing);
}

/** The row was swiped or something in it tapped. */
function recordSuggestionsUse(
  pacing: FriendSuggestionsPacing | undefined,
  today: DateString,
) {
  savePacing(withUse(pacing, today), pacing);
}

export {
  askSuggestedPerson,
  countSuggestionsShown,
  dismissSuggestedPerson,
  keepOverAnswer,
  readFriendSuggestions,
  recordSuggestionsUse,
  snoozeFriendSuggestions,
};
