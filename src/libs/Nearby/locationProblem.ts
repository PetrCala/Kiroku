/**
 * What is wrong with the last position read, shaped as a `useSyncExternalStore`
 * source. Known only once a position has been read, and never stored.
 * - `rough`: too vague to name a square. It is how the app finds out that
 *   precise location is off where the system doesn't say so (iOS).
 * - `none`: no position, and no square left that a friend could match with.
 */
type LocationProblem = 'rough' | 'none';

let problem: LocationProblem | undefined;
const listeners = new Set<() => void>();

function getLocationProblem(): LocationProblem | undefined {
  return problem;
}

function setLocationProblem(value: LocationProblem | undefined): void {
  if (value === problem) {
    return;
  }
  problem = value;
  listeners.forEach(listener => listener());
}

function subscribeToLocationProblem(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {getLocationProblem, setLocationProblem, subscribeToLocationProblem};
export type {LocationProblem};
