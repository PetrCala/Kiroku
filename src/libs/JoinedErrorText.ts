import type {JoinedSessionFailure} from '@userActions/JoinedSession';
import type {TranslationPaths} from '@src/languages/types';

type JoinedFailureKind = JoinedSessionFailure['kind'];

/** What the user was doing, where that changes what a refusal means. */
type JoinedErrorContext = 'join' | 'invite';

/**
 * What to tell the user for each way a joined session's request can fail. A
 * type, so a new kind of failure can't be added without a text.
 */
const ERROR_TEXT_PATHS: Record<JoinedFailureKind, TranslationPaths> = {
  leave_joined_required: 'joinedSession.error.leaveJoined',
  own_session_shared: 'joinedSession.error.leaveShared',
  too_far_apart: 'joinedSession.error.tooFarApart',
  session_ended: 'joinedSession.error.sessionEnded',
  joined_still_live: 'joinedSession.error.stillLive',
  full: 'joinedSession.error.full',
  not_found: 'joinedSession.error.gone',
  unable: 'joinedSession.error.unable',
  still_saving: 'joinedSession.error.stillSaving',
  rate_limited: 'joinedSession.error.rateLimited',
  offline: 'joinedSession.error.offline',
  unknown: 'joinedSession.error.generic',
};

/** The same while asking people to join. */
const INVITE_ERROR_TEXT_PATHS: Partial<
  Record<JoinedFailureKind, TranslationPaths>
> = {
  session_ended: 'joinedSession.invite.ended',
  unable: 'joinedSession.error.unableToInvite',
};

/** The text for a failed request about a joined session. */
function getJoinedErrorTextPath(
  kind: JoinedFailureKind,
  context: JoinedErrorContext,
): TranslationPaths {
  return (
    (context === 'invite' ? INVITE_ERROR_TEXT_PATHS[kind] : undefined) ??
    ERROR_TEXT_PATHS[kind]
  );
}

export default getJoinedErrorTextPath;
export type {JoinedErrorContext, JoinedFailureKind};
