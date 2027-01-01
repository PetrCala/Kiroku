import CONST from '@src/CONST';

/**
 * The code that joins a session: what a link, a QR code and the code screen
 * carry.
 */

const JOIN_CODE_PATTERN = new RegExp(
  `^[${CONST.SHARED_SESSION.JOIN_CODE_ALPHABET}]{${CONST.SHARED_SESSION.JOIN_CODE_LENGTH}}$`,
);

/**
 * The join code from a link, a QR code or typed by hand: spaces and dashes
 * dropped (people type `K7Q-X2M`), uppercased, and checked against the code
 * alphabet. `undefined` when it can't be a code, which the server answers with
 * the same 404 as for an unknown one.
 */
function normalizeJoinCode(input: unknown): string | undefined {
  if (typeof input !== 'string') {
    return undefined;
  }
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  return JOIN_CODE_PATTERN.test(code) ? code : undefined;
}

/** The shareable link for a join code (also what the QR code encodes). */
function getJoinLink(code: string): string {
  return `${CONST.SHARED_SESSION.LINK_BASE_URL}${code}`;
}

export {getJoinLink, normalizeJoinCode};
