/**
 * Whether the last position read was too vague to name a square, shaped as a
 * `useSyncExternalStore` source. It is how the app finds out that precise
 * location is off where the system doesn't say so (iOS). Known only once a
 * position has been read, and never stored.
 */
let isRough = false;
const listeners = new Set<() => void>();

function getIsLocationRough(): boolean {
  return isRough;
}

function setIsLocationRough(value: boolean): void {
  if (value === isRough) {
    return;
  }
  isRough = value;
  listeners.forEach(listener => listener());
}

function subscribeToLocationRough(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {getIsLocationRough, setIsLocationRough, subscribeToLocationRough};
