/** What came of asking the browser for the position. */
type LocationAnswer = 'granted' | 'denied';

/**
 * What the browser last did when this page asked for the position. Undefined
 * until something has asked since the page was loaded. Safari may go on
 * answering `prompt` to a permission query after the user has allowed it, so
 * what became of a real request is the better sign.
 */
let lastAnswer: LocationAnswer | undefined;

const listeners = new Set<() => void>();

/** `GeolocationPositionError.PERMISSION_DENIED` */
const PERMISSION_DENIED = 1;

function noteAnswer(answer: LocationAnswer): void {
  lastAnswer = answer;
  listeners.forEach(listener => listener());
}

/** Note that a position came through. */
function noteLocationRead(): void {
  noteAnswer('granted');
}

/** Note that one didn't. Only a denial says anything about the permission. */
function noteLocationError(error: Pick<GeolocationPositionError, 'code'>) {
  if (error.code === PERMISSION_DENIED) {
    noteAnswer('denied');
  }
}

function getLastLocationAnswer(): LocationAnswer | undefined {
  return lastAnswer;
}

/**
 * Hear about every answer, also one like the last: the user may have changed
 * the permission in the browser in between, which nothing here notices. Never
 * calls on native, where the system can be asked directly.
 */
function subscribeToLocationAnswers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  getLastLocationAnswer,
  noteLocationError,
  noteLocationRead,
  subscribeToLocationAnswers,
};
