/**
 * Params for the routes that take a group's link code: the public preview, the
 * signed-in one, and joining.
 */
type GroupCodeParams = {
  /** The code, already normalized (`normalizeGroupCode`). */
  code: string;
};

export default GroupCodeParams;
