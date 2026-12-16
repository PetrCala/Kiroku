import type {
  HeldSessionDelete,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

/**
 * The sessions without the one whose delete is being held. The same object when
 * there's nothing to leave out, so that nothing that depends on it runs again.
 */
function omitHeldSession(
  sessionsByUser: UserDrinkingSessionsList | undefined,
  held: HeldSessionDelete | undefined,
): UserDrinkingSessionsList | undefined {
  if (!held) {
    return sessionsByUser;
  }
  const sessions = sessionsByUser?.[held.userID];
  if (!sessions?.[held.sessionId]) {
    return sessionsByUser;
  }
  const others = {...sessions};
  delete others[held.sessionId];
  return {...sessionsByUser, [held.userID]: others};
}

export default omitHeldSession;
