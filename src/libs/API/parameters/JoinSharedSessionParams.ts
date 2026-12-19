import type OwnSessionChoice from './OwnSessionChoice';

/**
 * Params for `POST /v1/shared-sessions/join`: join the live session behind a
 * join code. Answers 428 with nothing written when the joiner is not friends
 * with the host and `confirmFriendship` is not `true`.
 */
type JoinSharedSessionParams = {
  /** The join code, already normalized (`normalizeJoinCode`). */
  code: string;

  /**
   * The proof the joiner saw that joining makes them friends with the host
   * (RFC §7.3). Send it only after showing the confirmation.
   */
  confirmFriendship?: boolean;

  /** What happens to the joiner's own live session. Absent means keep it. */
  ownSession?: OwnSessionChoice;
};

export default JoinSharedSessionParams;
