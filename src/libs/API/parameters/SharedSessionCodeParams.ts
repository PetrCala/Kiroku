/**
 * Params for the public join preview (`GET /v1/shared-sessions/join/:code`):
 * the join code from a link, a QR code or typed by hand.
 */
type SharedSessionCodeParams = {
  /** The join code, already normalized (`normalizeJoinCode`). */
  code: string;
};

export default SharedSessionCodeParams;
