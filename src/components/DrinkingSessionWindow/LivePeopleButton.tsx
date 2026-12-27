import React from 'react';
import JoinedPeopleButton from '@components/JoinedSession/JoinedPeopleButton';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import {isSchemaV2Session} from '@libs/SessionEntries';
import {isSharedSession} from '@libs/SharedSessionUtils';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';
import SessionPeopleButton from './SessionPeopleButton';

type LivePeopleButtonProps = {
  /** The live session */
  sessionId: DrinkingSessionId;
  session: DrinkingSession;

  /** The whole shared session, once it is shared and this device holds it */
  sharedSession?: SharedSession;

  /** Whether the user may share the session, or invite people to a shared one */
  canInvite: boolean;

  /** Whether other people's sessions are joined with it, see `useIsTogether` */
  isTogether: boolean;

  /** Show who they are */
  onTogetherPress: () => void;
};

/**
 * The live header's control for the people the user is out with: a shared
 * session's members, or the people whose sessions are joined with this one. A
 * session that is neither gets the joined kind wherever that's on.
 */
function LivePeopleButton({
  sessionId,
  session,
  sharedSession,
  canInvite,
  isTogether,
  onTogetherPress,
}: LivePeopleButtonProps) {
  const areJoinedSessionsOn = useJoinedSessionsEnabled();

  if (
    areJoinedSessionsOn &&
    !sharedSession &&
    !isSharedSession(session) &&
    isSchemaV2Session(session)
  ) {
    return (
      <JoinedPeopleButton
        sessionId={sessionId}
        joinedID={session.joined_id}
        canShare={canInvite}
        isTogether={isTogether}
        onTogetherPress={onTogetherPress}
      />
    );
  }
  return sharedSession || canInvite ? (
    <SessionPeopleButton sessionId={sessionId} sharedSession={sharedSession} />
  ) : null;
}

LivePeopleButton.displayName = 'LivePeopleButton';

export default LivePeopleButton;
export type {LivePeopleButtonProps};
