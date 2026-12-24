import ERRORS from '@src/ERRORS';

/**
 * Whether Firebase turned the password down, when a signed-in user confirms it
 * with their own email. It says `invalid-credential` where it protects against
 * guessing which emails have an account, and `wrong-password` elsewhere.
 */
function isWrongPasswordError(error: unknown): boolean {
  const code = (error as {code?: unknown} | null | undefined)?.code;
  return (
    code === ERRORS.AUTH.WRONG_PASSWORD ||
    code === ERRORS.AUTH.INVALID_CREDENTIAL
  );
}

export default isWrongPasswordError;
