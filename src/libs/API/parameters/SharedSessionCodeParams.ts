/**
 * Params for the public join preview (`GET /v1/shared-sessions/join/:code`):
 * the join code from a link, a QR code or typed by hand.
 */
type SharedSessionCodeParams = {
  /** The join code, already normalized (`normalizeJoinCode`). */
  code: string;

  /**
   * Whether the code of a joined session is wanted as well. Without it such a
   * code reads as a dead one. Sent only while joined sessions are on.
   */
  joined?: true;
};

export default SharedSessionCodeParams;
