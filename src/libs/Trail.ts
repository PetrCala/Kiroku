/**
 * A short event trail that travels with Crashlytics reports, so that a crash or
 * a bug report shows what the sync did just before it.
 *
 * This is a drinking tracker: nothing about a user's drinking, notes, places,
 * names, ids or typed text may get in. This module is the only way to write to
 * the trail, and it builds every line out of values from fixed sets. A value
 * outside its set is replaced or left out. Don't add a free-form string, an id,
 * a request parameter, an error message or report text.
 *
 * A line sends nothing by itself: it leaves the device with a later crash or
 * non-fatal of the same run. Web records nothing (`FirebaseCrashlytics`).
 * Nothing here throws, since the callers are on the sync path.
 */
import type {TupleToUnion} from 'type-fest';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';

const EVENTS = [
  'request_sent',
  'request_answered',
  'queue_stalled',
  'request_rejected',
  'update_skipped',
  'update_gap',
  'reconnect_catch_up',
  'bug_report',
] as const;

const CATCH_UP_REASONS = [
  'connectivity_resumed',
  'realtime_or_auth_reconnected',
  'foreground',
] as const;

type TrailEvent = TupleToUnion<typeof EVENTS>;

type CatchUpReason = TupleToUnion<typeof CATCH_UP_REASONS>;

type TrailFields = {
  /** The API command of the request */
  command?: string;

  /** The HTTP status or `jsonCode` of its answer */
  status?: number | string;

  /** What set off a catch-up */
  reason?: CatchUpReason;
};

/** The fields as they may be written, all of them out of fixed sets. */
type SafeFields = Partial<Record<keyof TrailFields, string>>;

const BUG_REPORT_NON_FATAL = '[Trail] Bug report filed';
const REJECTED_WRITE_NON_FATAL = '[Trail] Write rejected by the server';

const COMMANDS: ReadonlySet<string> = new Set(
  [WRITE_COMMANDS, READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS].flatMap(
    commands => Object.values<string>(commands),
  ),
);

const reportedRejections = new Set<string>();

// The types don't hold at runtime (a command comes back out of storage, a
// status out of a server's answer), so every value is checked here.
function toSafeFields({command, status, reason}: TrailFields): SafeFields {
  const fields: SafeFields = {};
  if (command !== undefined) {
    fields.command = COMMANDS.has(command) ? command : 'unknown';
  }
  // Three digits, so that no other number (an id, a count) can pass for one.
  const code = Number(status);
  if (Number.isInteger(code) && code >= 100 && code <= 999) {
    fields.status = String(code);
  }
  if (reason && CATCH_UP_REASONS.includes(reason)) {
    fields.reason = reason;
  }
  return fields;
}

function quietly(write: () => void) {
  try {
    write();
  } catch {
    // A lost line is better than a broken caller.
  }
}

/** Add one line to the trail. */
function add(event: TrailEvent, fields: TrailFields = {}) {
  quietly(() => {
    if (!EVENTS.includes(event)) {
      return;
    }
    const details = Object.entries(toSafeFields(fields))
      .map(([key, value]) => ` ${key}=${value}`)
      .join('');
    FirebaseCrashlytics.logBreadcrumb(`[Trail] ${event}${details}`);
  });
}

/**
 * The user filed a bug report: send a non-fatal, so that the trail leaves the
 * device without a crash. It takes no argument, so none of the report can
 * travel with it.
 */
function bugReported() {
  add('bug_report');
  quietly(() => FirebaseCrashlytics.recordNonFatal(BUG_REPORT_NON_FATAL));
}

/**
 * The server rejected a write and the queue dropped it, which loses what the
 * user did. Reported once per command and status per launch: Crashlytics keeps
 * only the last eight non-fatals of a run.
 */
function writeRejected(command: string, status: TrailFields['status']) {
  add('request_rejected', {command, status});
  quietly(() => {
    const attributes = toSafeFields({command, status});
    const signature = JSON.stringify(attributes);
    if (reportedRejections.has(signature)) {
      return;
    }
    reportedRejections.add(signature);
    FirebaseCrashlytics.recordNonFatal(REJECTED_WRITE_NON_FATAL, attributes);
  });
}

export {add, bugReported, writeRejected};
export type {CatchUpReason};
