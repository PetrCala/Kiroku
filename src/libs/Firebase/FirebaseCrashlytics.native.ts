import {
  getCrashlytics,
  log,
  recordError,
  setAttributes,
} from '@react-native-firebase/crashlytics';
import CONFIG from '@src/CONFIG';
import type {CrashlyticsAttributes} from './FirebaseCrashlyticsTypes';

/**
 * Record a non-fatal event named `name`, with `attributes` attached as custom keys.
 *
 * `Log.alert` has no other production sink in this fork: `LogCommand` in
 * `libs/Log.ts` is a stub that resolves without posting, and the client callback
 * only reaches `console.debug` plus opt-in Onyx log collection. Crashlytics is the
 * one sink that works in a release build, so `Log.alert` mirrors every alert
 * through here. Call it directly only for something that is not also an alert,
 * or the event is recorded twice.
 *
 * Collection is gated twice: by the `SEND_CRASH_REPORTS` build flag below, and by
 * the user's own preference inside the SDK (see `setCrashReportingCollectionEnabled`),
 * which makes these calls no-ops when the user has opted out. The body is wrapped so
 * reporting can never break the caller.
 */
function recordNonFatal(
  name: string,
  attributes: CrashlyticsAttributes = {},
): void {
  if (!CONFIG.SEND_CRASH_REPORTS) {
    return;
  }
  try {
    const crashlytics = getCrashlytics();
    const customKeys: Record<string, string> = {};
    Object.entries(attributes).forEach(([key, value]) => {
      customKeys[key] = String(value);
    });
    setAttributes(crashlytics, customKeys);
    log(crashlytics, name);
    // A non-fatal needs an Error to group by. Passing `name` as the jsErrorName
    // keeps every occurrence in one issue instead of grouping on the JS stack,
    // which differs per build.
    recordError(crashlytics, new Error(name), name);
  } catch {
    // Never let crash reporting itself break the caller.
  }
}

/**
 * Add a line to the Crashlytics breadcrumb log. Unlike `recordNonFatal` this
 * creates no issue: the line only ships with the next crash or non-fatal of
 * the session, which makes it cheap enough for routine state transitions.
 */
function addLogLine(message: string): void {
  if (!CONFIG.SEND_CRASH_REPORTS) {
    return;
  }
  try {
    log(getCrashlytics(), message);
  } catch {
    // Never let crash reporting itself break the caller.
  }
}

export default {recordNonFatal, addLogLine};
