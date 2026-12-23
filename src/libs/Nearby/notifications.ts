import CONST from '@src/CONST';
import type {NearbyMatch} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

const {FRIEND_NEARBY, FRIEND_NEARBY_ASK} = CONST.NOTIFICATIONS.TYPE;

/** Whether a push of this type is about a friend nearby. */
function isNearbyNotification(type: string | undefined): boolean {
  return type === FRIEND_NEARBY || type === FRIEND_NEARBY_ASK;
}

/** What a match is called in the notification list, by what it says. */
function getNearbyNotificationType(match: NearbyMatch) {
  return match.asked_by_friend ? FRIEND_NEARBY_ASK : FRIEND_NEARBY;
}

/**
 * A match is one notice, and the friend asking to join is another. Reading the
 * same match again makes the same notice.
 */
function getNoticeKey(friendID: UserID, match: NearbyMatch): string {
  return `${getNearbyNotificationType(match)}:${friendID}:${match.at}`;
}

const NO_NOTICES: string[] = [];

/**
 * The notices that have had their one chance at the banner since the app was
 * launched, and the ones in the banner now. In memory, like the matches, and
 * shaped as a `useSyncExternalStore` source.
 */
const seenNotices = new Set<string>();
let shownNotices = NO_NOTICES;
const listeners = new Set<() => void>();

function setShownNotices(next: string[]): void {
  if (next === shownNotices) {
    return;
  }
  shownNotices = next;
  listeners.forEach(listener => listener());
}

function getShownNotices(): string[] {
  return shownNotices;
}

/**
 * Put the notices that are new in the banner. With `isInView` the user is
 * looking at the same thing already, which counts as having seen them.
 */
function announceNotices(noticeKeys: string[], isInView: boolean): void {
  const fresh = noticeKeys.filter(key => !seenNotices.has(key));
  fresh.forEach(key => seenNotices.add(key));
  if (fresh.length === 0 || isInView) {
    return;
  }
  setShownNotices(fresh);
}

function hideNotices(): void {
  setShownNotices(NO_NOTICES);
}

function subscribeToNotices(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  announceNotices,
  getNearbyNotificationType,
  getNoticeKey,
  getShownNotices,
  hideNotices,
  isNearbyNotification,
  subscribeToNotices,
};
