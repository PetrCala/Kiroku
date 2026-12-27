/**
 * Calls `callback` each time the app comes back to the front.
 *
 * @returns Call it to stop
 */
type AddCameToFrontListener = (callback: () => void) => () => void;

export default AddCameToFrontListener;
