/**
 * A successful kiroku-api response is proof that the API is reachable, which
 * is a stronger signal than any healthz probe. HttpUtils reports each one
 * here, and UserConnectionProvider listens so a probe that timed out on the
 * device cannot hold the app offline while real requests are being answered
 * (#1919).
 */
type Listener = () => void;

const listeners = new Set<Listener>();

/** Subscribe to successful API responses. Returns the unsubscribe function. */
function onApiReachable(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called by the request layer on every successful kiroku-api response. */
function markApiReachable() {
  listeners.forEach(listener => listener());
}

export {onApiReachable, markApiReachable};
