import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {getSessionErrorKind} from '@libs/SessionErrorKind';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  JoinedInvite,
  SessionInvite,
} from '@src/types/onyx';
import {declineJoinedInvite as sendJoinedDecline} from './JoinedSession';
import {answerInviteFrom} from './Nearby';
import {respondToSessionInvite} from './SharedSession';

/**
 * Answering a friend's invite to a session from the Home card (Sessions v2 W6a,
 * RFC §7.2). Accepting opens the accept screen, which holds the
 * friendship confirmation and the move-or-keep choice; declining happens on the
 * card itself, here.
 */

/** `merge userDataList { [uid]: { session_invites: { [sessionId]: value } } }` */
function sessionInviteUpdate(
  uid: string,
  sessionId: DrinkingSessionId,
  value: SessionInvite | null,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.USER_DATA_LIST,
    value: {[uid]: {session_invites: {[sessionId]: value}}},
  };
}

/**
 * Decline a pending invite. It leaves the card at once and comes back if the
 * server refuses, and the error is passed on so the card can say so. A 404
 * means there was no pending invite left to decline (it was answered on
 * another device, or the session ended and took it along), which is the same
 * outcome: the invite stays gone and nothing is reported.
 *
 * It says no to the inviter's nearby match too (`answerInviteFrom`).
 */
async function declineSessionInvite(
  invite: PendingSessionInvite,
): Promise<void> {
  const uid = getFirebaseAuth().currentUser?.uid;
  if (!uid) {
    return;
  }
  const {sessionId, ...record} = invite;
  await answerInviteFrom(invite.invited_by, async () => {
    Onyx.update([sessionInviteUpdate(uid, sessionId, null)]);
    try {
      await respondToSessionInvite(sessionId, {accept: false});
    } catch (error) {
      if (getSessionErrorKind(error) === 'not_found') {
        return;
      }
      // Back before the match is, which it hides.
      await Onyx.update([sessionInviteUpdate(uid, sessionId, record)]);
      throw error;
    }
  });
}

/** `merge userDataList { [uid]: { joined_invites: { [joinedID]: value } } }` */
function joinedInviteUpdate(
  uid: string,
  joinedID: string,
  value: JoinedInvite | null,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.USER_DATA_LIST,
    value: {[uid]: {joined_invites: {[joinedID]: value}}},
  };
}

/** The same for an invite to join sessions (docs/joined-sessions.md, 4.4). */
async function declineJoinedInvite(invite: JoinedInvite): Promise<void> {
  const uid = getFirebaseAuth().currentUser?.uid;
  if (!uid) {
    return;
  }
  const joinedID = invite.joined_id;
  Onyx.update([joinedInviteUpdate(uid, joinedID, null)]);
  const {kind} = await sendJoinedDecline(joinedID);
  if (kind === 'ok' || kind === 'not_found') {
    return;
  }
  Onyx.update([joinedInviteUpdate(uid, joinedID, invite)]);
  throw new Error(`Declining the invite failed: ${kind}`);
}

export default declineSessionInvite;
export {declineJoinedInvite};
