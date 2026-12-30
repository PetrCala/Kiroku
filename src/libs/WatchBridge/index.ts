/**
 * Watch credential bridge, iOS-only (see ./index.ios.ts). On every other
 * platform (and under jest, where the native module is absent) there is no
 * watch to feed, so initialization is a no-op.
 */
function init(): void {}

/** What a person's sign-out does for the watch. No watch, nothing to do. */
function markSignOut(): Promise<void> {
  return Promise.resolve();
}

function cancelSignOut(): void {}

function resumeLogin(): void {}

function unlink(): Promise<void> {
  return Promise.resolve();
}

export default {init, markSignOut, cancelSignOut, resumeLogin, unlink};
