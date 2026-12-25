/**
 * Names of timezones: which one the device is in, which spelling to store, and
 * which one this engine takes. See `docs/timezones.md`.
 *
 * A name can come from another platform, an older version of the app or a newer
 * timezone database, and an engine throws a `RangeError` for one it doesn't
 * know. Some engines don't even take back the name they report themselves. So
 * a name is tried out before it reaches a formatter, and replaced if refused.
 *
 * `CONST` asks for the device's timezone while the app's modules load. Nothing
 * in here may throw, or import more than the list of names.
 */
import {timezoneBackwardMap} from '@src/TIMEZONES';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const UTC: SelectedTimezone = 'Etc/UTC';

/**
 * UTC under each name an engine may know it by, best first. `Africa/Abidjan` is
 * a place on UTC all year, for an engine that knows places only.
 */
const UTC_NAMES: readonly string[] = [UTC, 'UTC', 'GMT', 'Africa/Abidjan'];

/** Whether the engine takes a name. Trying one out builds a formatter, which is slow. */
const validityCache = new Map<string, boolean>();

const sanitizedNames = new Map<string, SelectedTimezone>();

/**
 * iOS takes any abbreviation without an error, and reads `CEST` on the device's
 * clock and `AST` on Alaska's. So one only counts if it's an IANA name.
 */
function isLooseAbbreviation(name: string): boolean {
  return (
    /^[a-z]+$/i.test(name) &&
    !UTC_NAMES.includes(name) &&
    !Object.prototype.hasOwnProperty.call(timezoneBackwardMap, name)
  );
}

function canFormatInTimezone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: name}).formatToParts(0);
    return true;
  } catch {
    return false;
  }
}

/** Whether this engine takes `name` as a timezone. */
function isValidTimezone(name: unknown): name is SelectedTimezone {
  if (typeof name !== 'string' || name.trim().length === 0) {
    return false;
  }
  const cached = validityCache.get(name);
  if (cached !== undefined) {
    return cached;
  }
  const isValid = !isLooseAbbreviation(name) && canFormatInTimezone(name);
  validityCache.set(name, isValid);
  return isValid;
}

/**
 * The current IANA name for `name`, for storing and comparing. Engines disagree
 * about spellings, and two devices with the same clock must store the same one.
 */
function getCanonicalTimezone(name: string): SelectedTimezone {
  // Stored data can hold anything: a value of another type, or a name such as
  // `constructor`, which every object has.
  if (typeof name !== 'string') {
    return UTC;
  }
  return Object.prototype.hasOwnProperty.call(timezoneBackwardMap, name)
    ? timezoneBackwardMap[name]
    : (name as SelectedTimezone);
}

/** UTC under a name this engine takes, if it takes any. */
function getFallbackTimezone(): SelectedTimezone {
  return UTC_NAMES.find(isValidTimezone) ?? UTC;
}

/** Another spelling of the same timezone that this engine takes, or UTC. */
function findSubstitute(name: string): SelectedTimezone {
  const canonicalName = getCanonicalTimezone(name);
  const oldNames = Object.keys(timezoneBackwardMap).filter(
    oldName => timezoneBackwardMap[oldName] === canonicalName,
  );
  return (
    [canonicalName, ...oldNames].find(isValidTimezone) ?? getFallbackTimezone()
  );
}

/**
 * A name this engine takes, for handing to a formatter: `name` itself, else
 * another spelling of it, else UTC.
 */
function sanitizeTimezone(name: unknown): SelectedTimezone {
  if (isValidTimezone(name)) {
    return name;
  }
  if (typeof name !== 'string') {
    return getFallbackTimezone();
  }
  let sanitized = sanitizedNames.get(name);
  if (!sanitized) {
    sanitized = findSubstitute(name);
    sanitizedNames.set(name, sanitized);
  }
  return sanitized;
}

/**
 * The timezone the device is in now, under its canonical name. Read it when you
 * need it and don't keep it: it changes while the app is open.
 */
function getDeviceTimezone(): SelectedTimezone {
  let name: string | undefined;
  try {
    name = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // An engine can fail on the device's own timezone. UTC is the answer then.
  }
  return getCanonicalTimezone(sanitizeTimezone(name));
}

export {
  getCanonicalTimezone,
  getDeviceTimezone,
  isValidTimezone,
  sanitizeTimezone,
};
