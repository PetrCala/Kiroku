import type {OnyxCollection} from 'react-native-onyx';
import {getPushIDTime} from '@libs/PushIDUtils';
import {
  getSessionEntries,
  isSchemaV2Session,
  sumEntryCounts,
} from '@libs/SessionEntries';
import {getDefaultSessionName} from '@libs/SessionName';
import {isSharedSession} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  SessionInvite,
  SharedSession,
  SharedSessionPreview,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/**
 * Who an invite names as its sender once that account is deleted: kiroku-api
 * anonymizes a deleted author to this (`DELETED_ACCOUNT_UID`).
 */
const DELETED_ACCOUNT_ID = 'deleted_account';

/**
 * What can happen to the joiner's own live solo session (RFC §7.5, decision
 * 22), as the Join screen offers it:
 *
 * - `choose`: move its drinks in (the first choice) or keep it separate;
 * - `move`: nothing to choose, it has no drinks and no photos, so it is moved
 *   in without asking and the joiner isn't left with an empty second session;
 * - `keep`: it can only stay separate, for `keepReason`.
 */
type OwnSessionOffer =
  | {sessionId: DrinkingSessionId; drinkCount: number; type: 'choose'}
  | {sessionId: DrinkingSessionId; drinkCount: number; type: 'move'}
  | {
      sessionId: DrinkingSessionId;
      drinkCount: number;
      type: 'keep';
      keepReason: 'photos' | 'legacy';
    };

/**
 * The joiner's own live session, if the live buffer holds one that isn't
 * shared, and what the Join screen may offer for it.
 *
 * Only a schema 2 session can move: the server takes its `entries`, and a
 * legacy session has none. One with photos can't either: photos are filed
 * under their owner's session and a shared session has no photo ops yet, so
 * the server refuses that move with a 409. The buffer never holds photos
 * added while the session runs, so the stored copy is checked as well.
 */
function getOwnSessionOffer(
  buffered: DrinkingSession | null | undefined,
  stored: DrinkingSession | null | undefined,
): OwnSessionOffer | undefined {
  if (!buffered?.ongoing || !buffered.id || isSharedSession(buffered)) {
    return undefined;
  }
  const sessionId = buffered.id;
  const drinkCount = sumEntryCounts(getSessionEntries(buffered));
  const hasPhotos =
    Object.keys(buffered.photos ?? {}).length > 0 ||
    Object.keys(stored?.photos ?? {}).length > 0;
  if (hasPhotos) {
    return {sessionId, drinkCount, type: 'keep', keepReason: 'photos'};
  }
  if (!isSchemaV2Session(buffered)) {
    return {sessionId, drinkCount, type: 'keep', keepReason: 'legacy'};
  }
  return {sessionId, drinkCount, type: drinkCount > 0 ? 'choose' : 'move'};
}

/**
 * The shared session this code belongs to, when the signed-in user is
 * already an active member of it, so the Join screen can open it instead of
 * asking again. Only members who may invite are sent the code, so this finds
 * the session for them and for nobody else; the server answers a repeated
 * join with the session too, so the others still end up in it.
 */
function findJoinedSessionForCode(
  code: string,
  userID: UserID | undefined,
  sharedSessions: OnyxCollection<SharedSession>,
): DrinkingSessionId | undefined {
  if (!userID || !sharedSessions) {
    return undefined;
  }
  for (const [key, shared] of Object.entries(sharedSessions)) {
    if (
      shared?.join_code === code &&
      shared.ongoing === true &&
      shared.members?.[userID]?.status === CONST.SESSION.MEMBER_STATUS.ACTIVE
    ) {
      return key.slice(ONYXKEYS.COLLECTION.SHARED_SESSION.length);
    }
  }
  return undefined;
}

/**
 * The user's own shared session that a preview shows, if they are in it. The
 * preview doesn't carry the id, and a member who may not invite has no code to
 * match either, so it goes by when the session started and by its host. That
 * way the user isn't told that they would leave a session by joining that same
 * one.
 *
 * Only the shared document names the host; the user's own copy never does. When
 * this device doesn't hold the document, the start time alone decides. Two
 * sessions can have the same one, above all when it was edited, since an edited
 * start time is rounded to the minute. The server then still refuses the join
 * and names the one to leave.
 */
function findSessionOfPreview(
  preview: SharedSessionPreview | undefined,
  storedSessions: DrinkingSessionList | undefined,
  sharedSessions: OnyxCollection<SharedSession>,
): DrinkingSessionId | undefined {
  if (!preview || !storedSessions) {
    return undefined;
  }
  return Object.entries(storedSessions).find(([sessionId, session]) => {
    if (
      !session?.ongoing ||
      !isSharedSession(session) ||
      session.start_time !== preview.start_time
    ) {
      return false;
    }
    const hostID =
      sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`]
        ?.admin_uid;
    return !hostID || hostID === preview.host.userID;
  })?.[0];
}

/**
 * The name to show for a session someone was invited to: the name the host
 * typed, when the invite carries one, or the generated default
 * (`getDefaultSessionName`) like any unnamed session.
 *
 * The invite doesn't say when the session started, but its id does: a session
 * id is a push id minted when the session starts (`getPushIDTime`). The
 * viewer's own timezone stands in for the session's. With an id that isn't a
 * push id there is nothing to build a name from, and this is `undefined`.
 */
function getInvitedSessionName(
  invite: Pick<SessionInvite, 'session_id' | 'name'>,
  timezone: SelectedTimezone | undefined,
): string | undefined {
  const typed = invite.name?.trim();
  if (typed) {
    return typed;
  }
  const startTime = getPushIDTime(invite.session_id);
  if (startTime === undefined) {
    return undefined;
  }
  return getDefaultSessionName(
    {
      start_time: startTime,
      timezone,
      ongoing: true,
      type: CONST.SESSION.TYPES.LIVE,
    },
    // Nor does it say when the host's day starts.
    CONST.DAY_BOUNDARY.MIDNIGHT,
  );
}

/**
 * Whether an inviter can be named: a real account whose profile this device
 * has. A deleted account, or one with no profile here, is shown as a generic
 * person.
 */
function isKnownInviter(
  inviterID: UserID | undefined,
  displayName: string | undefined,
): inviterID is UserID {
  return (
    !!inviterID && inviterID !== DELETED_ACCOUNT_ID && !!displayName?.trim()
  );
}

export {
  findJoinedSessionForCode,
  findSessionOfPreview,
  getInvitedSessionName,
  getOwnSessionOffer,
  isKnownInviter,
};
export type {OwnSessionOffer};
