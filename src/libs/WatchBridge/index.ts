/**
 * Watch credential bridge, iOS-only (see ./index.ios.ts). On every other
 * platform (and under jest, where the native module is absent) there is no
 * watch to feed, so initialization is a no-op.
 */
function init(): void {}

/** Signs out the watch before the phone signs out. No watch, nothing to do. */
function unlink(): Promise<void> {
  return Promise.resolve();
}

export default {init, unlink};
