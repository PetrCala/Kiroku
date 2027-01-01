import {useFirebase} from '@context/global/FirebaseContext';
import useJoinedSession from '@hooks/useJoinedSession';
import {getJoinedRoundTargets} from '@libs/JoinedSessionUtils';
import {getRoundTargets} from '@libs/SharedSessionRights';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';

/** A round needs someone besides the user: alone, it would only be Add again. */
const MIN_ROUND_PEOPLE = 2;

type RoundTargets = {
  /** Whether a round goes to a joined session, not to a shared one */
  isJoined: boolean;

  /** How many people a round would be for now */
  roundCount: number;

  canLogRounds: boolean;
};

/** Who a round logged in `session` would reach, as this device knows it. */
function useRoundTargets(
  session: DrinkingSession,
  sharedSession: SharedSession | undefined,
): RoundTargets {
  const joinedSession = useJoinedSession(session.joined_id);
  const {auth} = useFirebase();

  const isJoined = !sharedSession && !!joinedSession;
  const getTargets = () =>
    isJoined
      ? getJoinedRoundTargets(joinedSession, auth.currentUser?.uid ?? '')
      : getRoundTargets(sharedSession);
  const roundCount = session.ongoing ? getTargets().length : 0;

  return {isJoined, roundCount, canLogRounds: roundCount >= MIN_ROUND_PEOPLE};
}

export default useRoundTargets;
export type {RoundTargets};
