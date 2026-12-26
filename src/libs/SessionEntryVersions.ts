import isEqual from 'lodash/isEqual';
import isPlainObject from 'lodash/isPlainObject';
import mapValues from 'lodash/mapValues';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

/** When a drink was last changed, or logged when it never was. */
function getEntryStamp(entry: SessionEntry): number {
  return entry.edited_at ?? entry.created_at ?? 0;
}

/** Whether two versions of a drink say the same, whenever each was stamped. */
function isSameDrink(a: SessionEntry, b: SessionEntry): boolean {
  const unstamped = {created_at: 0, edited_at: 0};
  return isEqual({...a, ...unstamped}, {...b, ...unstamped});
}

/**
 * Whether `theirs`, the server's version of one of the user's drinks, is behind
 * `mine`, the live buffer's. The user's own change to a drink goes to the
 * buffer first, and to the server's copy only with its answer. A read sent
 * before the change can put the older version back even after that.
 *
 * A deletion is final (RFC §6), so the version without it is the older one.
 * Otherwise the stamps tell, both on the server's clock
 * (`DateUtils.getServerTime`). Two versions that say the same are never apart,
 * so the buffer takes over the server's own stamp as soon as it has it.
 */
function isOlderVersion(theirs: SessionEntry, mine: SessionEntry): boolean {
  if (!!theirs.deleted !== !!mine.deleted) {
    return !!mine.deleted;
  }
  return (
    !isSameDrink(theirs, mine) && getEntryStamp(theirs) < getEntryStamp(mine)
  );
}

/**
 * What to merge into `mine` to make it `theirs`. A merge keeps what the new
 * value leaves out, so that goes by name, inside an object of the drink too
 * (whom a round reached).
 */
function getMergePatch(
  theirs: Record<string, unknown>,
  mine: Record<string, unknown>,
): Record<string, unknown> {
  const dropped = Object.keys(mine).filter(field => !(field in theirs));
  return {
    ...mapValues(theirs, (value, field) =>
      isPlainObject(value) && isPlainObject(mine[field])
        ? getMergePatch(
            value as Record<string, unknown>,
            mine[field] as Record<string, unknown>,
          )
        : value,
    ),
    ...Object.fromEntries(dropped.map(field => [field, null])),
  };
}

/** What to merge into the user's version of a drink to make it `theirs`. */
function getEntryPatch(
  theirs: SessionEntry,
  mine: SessionEntry | undefined,
): Record<string, unknown> {
  return getMergePatch(theirs, mine ?? {});
}

export {getEntryPatch, isOlderVersion, isSameDrink};
