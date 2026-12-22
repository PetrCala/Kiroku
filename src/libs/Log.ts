import CONFIG from '@src/CONFIG';
import Logger from './common/Logger';
import FirebaseCrashlytics from './Firebase/FirebaseCrashlytics';
import type {CrashlyticsAttributes} from './Firebase/FirebaseCrashlyticsTypes';

// Levels that are worth waking someone up for. `Logger.add` prefixes every line
// it hands to the client callback, so the prefix is the only severity signal
// this callback gets.
const SURFACED_LEVEL_PREFIXES = ['[alrt]', '[warn]'];

// `babel-plugin-transform-remove-console` deletes every `console.debug` from a
// native release bundle (see `babel.config.js`), and an ad-hoc test build is
// one. Ad-hoc builds exist to be debugged, so let the two loud levels through
// there on `console.warn`, which the babel plugin keeps. Everything quieter
// stays on `console.debug`, so a test build's log volume, and its performance,
// still resemble production. `CONFIG.IS_IN_ADHOC` is read from the bundled env
// file, so this costs one boolean and pulls nothing new onto the launch path;
// deciding it from `getEnvironment()` instead would drag `betaChecker` (and, on
// Android, Onyx and `actions/AppUpdate`) into Log's import graph.
function writeToConsole(message: string, extraData: unknown): void {
  if (
    CONFIG.IS_IN_ADHOC &&
    SURFACED_LEVEL_PREFIXES.some(prefix => message.startsWith(prefix))
  ) {
    // eslint-disable-next-line no-console
    console.warn(message, extraData);
    return;
  }
  console.debug(message, extraData);
}

type AlertParameters = Parameters<Logger['alert']>[1];

// An alert's context is a code or a one-line message. A longer string is a
// payload, and only its head is worth a custom key.
const MAX_ATTRIBUTE_LENGTH = 200;

/**
 * The part of an alert's parameters that may leave the device as Crashlytics
 * custom keys. Alert parameters often hold whole payloads (an Apple sign-in
 * response, the request behind a failed API call), so only flat values cross
 * over, with strings and Errors cut short. Objects and arrays stay local, and
 * so does the call-site stack `Logger.alert` adds, which would only bury the
 * keys worth reading.
 */
function toCrashlyticsAttributes(
  parameters: AlertParameters,
): CrashlyticsAttributes {
  if (parameters instanceof Error) {
    return {error: String(parameters).slice(0, MAX_ATTRIBUTE_LENGTH)};
  }
  if (typeof parameters !== 'object' || Array.isArray(parameters)) {
    return {};
  }
  const attributes: CrashlyticsAttributes = {};
  Object.entries(parameters).forEach(([key, value]) => {
    if (key === 'stack') {
      return;
    }
    if (
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null ||
      value === undefined
    ) {
      attributes[key] = value;
    } else if (typeof value === 'string' || value instanceof Error) {
      attributes[key] = String(value).slice(0, MAX_ATTRIBUTE_LENGTH);
    }
  });
  return attributes;
}

// Crashlytics keeps only the last eight non-fatals of a session. An alert on a
// hot path (a missing translation in a list row) would push every other report
// out, at one native call per render, so an identical alert is reported once
// per launch.
const reportedAlerts = new Set<string>();

/**
 * Mirror an alert into Crashlytics as a non-fatal named after its message.
 * Nothing else carries an alert out of a release build. `recordNonFatal` applies
 * the `SEND_CRASH_REPORTS` build flag and the user's crash-reporting preference,
 * and is a no-op on web.
 */
function reportAlertToCrashlytics(
  message: string,
  parameters: AlertParameters,
): void {
  const attributes = toCrashlyticsAttributes(parameters);
  const signature = `${message} ${JSON.stringify(attributes)}`;
  if (reportedAlerts.has(signature)) {
    return;
  }
  reportedAlerts.add(signature);
  FirebaseCrashlytics.recordNonFatal(message, attributes);
}

// Lines go to the console and nowhere else: nothing is stored or sent to a
// server.
const Log = new Logger({
  clientLoggingCallback: writeToConsole,
  // Dev and ad-hoc builds only. Lines carry request payloads, which production
  // web would show in the browser console, and a store build would serialize
  // each one for nobody to read.
  isDebug: __DEV__ || CONFIG.IS_IN_ADHOC,
});

// The client callback above only sees the formatted line (`[alrt] message -
// {json}`), which is no use as an issue name. Wrapping `alert` hands Crashlytics
// the bare message and the parameters while both are still separate.
const logAlert = Log.alert.bind(Log);
Log.alert = (message, parameters = {}, includeStackTrace = true) => {
  logAlert(message, parameters, includeStackTrace);
  reportAlertToCrashlytics(message, parameters);
};

export default Log;
