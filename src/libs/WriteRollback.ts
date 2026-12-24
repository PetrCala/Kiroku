import isPlainObject from 'lodash/isPlainObject';
import mapValues from 'lodash/mapValues';
import Onyx from 'react-native-onyx';
import * as PersistedRequests from '@userActions/PersistedRequests';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * What a write has to put back if the server refuses it, for its `failureData`.
 *
 * That is what the device held before the change, and with writes queued offline
 * it isn't what the device holds now: the change before this one may not have
 * been answered either, and would be put back by this one's rollback.
 *
 * Apply the result with a merge. Merged objects come back key by key, so that
 * a key only the refused change had goes again.
 */

/** The keys a value can be put back under. */
type RestorableKey =
  | typeof ONYXKEYS.PREFERENCES
  | typeof ONYXKEYS.PREFERRED_THEME
  | typeof ONYXKEYS.NVP_PREFERRED_LOCALE
  | typeof ONYXKEYS.USER_DATA_LIST;

const held: Partial<Record<RestorableKey, unknown>> = {};
(
  [
    ONYXKEYS.PREFERENCES,
    ONYXKEYS.PREFERRED_THEME,
    ONYXKEYS.NVP_PREFERRED_LOCALE,
    ONYXKEYS.USER_DATA_LIST,
  ] as const
).forEach(key => {
  // eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope wiring; actions read this outside React, with no context to hang a useOnyx on
  Onyx.connect({
    key,
    callback: value => {
      held[key] = value;
    },
  });
});

function getAt(value: unknown, path: string[]): unknown {
  return path.reduce<unknown>(
    (current, key) =>
      isPlainObject(current)
        ? (current as Record<string, unknown>)[key]
        : undefined,
    value,
  );
}

/** `earlierUndos` is what the unanswered writes would put back, oldest first. */
function getUndo(
  change: unknown,
  current: unknown,
  earlierUndos: unknown[],
): unknown {
  // The oldest one knows what was there before all of them.
  const before = earlierUndos.length > 0 ? earlierUndos[0] : current;
  if (!isPlainObject(change) || !isPlainObject(before)) {
    return before ?? null;
  }
  return mapValues(change as Record<string, unknown>, (value, key) =>
    getUndo(
      value,
      getAt(current, [key]),
      earlierUndos
        .map(undo => getAt(undo, [key]))
        .filter(undo => undo !== undefined),
    ),
  );
}

/**
 * What was at `path` in `key` before `change` and before every change to it
 * that the server hasn't answered. Null when there was nothing.
 */
function getValueToRestore<T>(
  key: RestorableKey,
  path: string[],
  change: T,
): T | null {
  const earlierUndos = PersistedRequests.getUnanswered()
    .flatMap(request => request.failureData ?? [])
    .filter(update => update.key === key)
    .map(update => getAt(update.value, path))
    .filter(undo => undo !== undefined);
  return getUndo(change, getAt(held[key], path), earlierUndos) as T | null;
}

/**
 * The same for every field in `changes`, which is merged into the object at
 * `path`. The object itself is never taken away: the rest of it may have come
 * from the server in the meantime.
 */
function getFieldsToRestore<T extends Record<string, unknown>>(
  key: RestorableKey,
  path: string[],
  changes: T,
): T {
  return mapValues(changes, (value, field) =>
    getValueToRestore(key, [...path, field], value),
  ) as T;
}

export {getFieldsToRestore, getValueToRestore};
