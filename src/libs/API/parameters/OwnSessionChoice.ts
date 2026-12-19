import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {DrinkingSessionId} from '@src/types/onyx';

/**
 * What a joiner chose to do with their own live solo session (RFC §7.5,
 * decision 22): `move` turns its drinks into entries of the shared session and
 * removes it, `keep` leaves it live. Absent means `keep`.
 */
type OwnSessionChoice = {
  /** The joiner's own live session. */
  sessionId: DrinkingSessionId;

  /** Move its drinks into the shared session, or keep it separate. */
  mode: ValueOf<typeof CONST.SHARED_SESSION.OWN_SESSION_MODE>;
};

export default OwnSessionChoice;
