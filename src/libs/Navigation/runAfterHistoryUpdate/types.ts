/**
 * Runs `callback` once the browser's history has the navigation that was just
 * made. Call it right after a navigation that changes what's on screen.
 */
type RunAfterHistoryUpdate = (callback: () => void) => void;

export default RunAfterHistoryUpdate;
