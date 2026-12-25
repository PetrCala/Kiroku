import findLastIndex from 'lodash/findLastIndex';
import groupBy from 'lodash/groupBy';
import isEmpty from 'lodash/isEmpty';
import isPlainObject from 'lodash/isPlainObject';
import mapValues from 'lodash/mapValues';
import union from 'lodash/union';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';

/**
 * Changes that land on an object replaced earlier in the same `Onyx.update`.
 *
 * An answer replaces an object with a merge of `null` followed by a merge of
 * the object. iOS and Android store that object as it was in that one update.
 * What a later update of the same batch merges into it reaches memory but not
 * storage, a field it removes can stay in memory as a `null`, and an object it
 * replaces in there keeps Onyx's own mark for a replaced one. So the later
 * change has to be in the object before Onyx gets it.
 */

type Fields = Record<string, unknown>;

/** `target` with `patch` merged in the way Onyx does it: a `null` removes. */
function withPatch(target: unknown, patch: Fields): Fields {
  const base = isPlainObject(target) ? (target as Fields) : {};
  const result: Fields = {};
  // Plain loops: a full snapshot of the user's sessions goes through here.
  Object.keys({...base, ...patch}).forEach(field => {
    const change = patch[field];
    const value = change === undefined ? base[field] : change;
    if (value === undefined || value === null) {
      return;
    }
    result[field] = isPlainObject(change)
      ? withPatch(base[field], change as Fields)
      : value;
  });
  return result;
}

/**
 * What merging `patches` one after another comes to, as two merges: first a
 * `null` for every object that is replaced, then everything else, with each of
 * those objects as the last patch leaves it.
 */
function combine(patches: Fields[]): {cleared: Fields; merged: Fields} {
  const cleared: Fields = {};
  const merged: Fields = {};
  union(...patches.map(patch => Object.keys(patch))).forEach(field => {
    const values = patches
      .map(patch => patch[field])
      .filter(value => value !== undefined);
    // Anything but an object overwrites what came before it.
    const overwrittenAt = findLastIndex(values, value => !isPlainObject(value));
    const objects = values.slice(overwrittenAt + 1) as Fields[];
    if (overwrittenAt < 0) {
      const inner = combine(objects);
      merged[field] = inner.merged;
      if (!isEmpty(inner.cleared)) {
        cleared[field] = inner.cleared;
      }
      return;
    }
    merged[field] =
      objects.length > 0
        ? objects.reduce<Fields>(
            (object, patch) => withPatch(object, patch),
            {},
          )
        : values.at(-1);
    if (values.some(isPlainObject)) {
      cleared[field] = null;
    }
  });
  return {cleared, merged};
}

function isObjectMerge(update: OnyxUpdate): boolean {
  return update.onyxMethod === Onyx.METHOD.MERGE && isPlainObject(update.value);
}

/** The keys an update writes. One that writes several holds them in its value. */
function getWrittenKeys(update: OnyxUpdate): string[] {
  return update.onyxMethod === Onyx.METHOD.MERGE ||
    update.onyxMethod === Onyx.METHOD.SET
    ? [update.key]
    : Object.keys(update.value ?? {});
}

/**
 * The merges of one key as the two that `combine` makes of them, or
 * `undefined` when they replace no object.
 */
function getCombinedMerges(merges: OnyxUpdate[]): OnyxUpdate[] | undefined {
  const {cleared, merged} = combine(
    merges.map(update => update.value as Fields),
  );
  return isEmpty(cleared)
    ? undefined
    : [cleared, merged].map(value => ({...merges[0], value}) as OnyxUpdate);
}

/**
 * `updates` with every change to an object they replace made in the object
 * itself. They come to the same data, and what iOS and Android store is what is
 * in memory.
 *
 * A key that anything but merges of objects writes is left as it is: Onyx
 * stores the whole value of one that is set.
 */
function withChangesInReplacedObjects(updates: OnyxUpdate[]): OnyxUpdate[] {
  const writtenOtherwise = new Set(
    updates.filter(update => !isObjectMerge(update)).flatMap(getWrittenKeys),
  );
  const combinedByKey = mapValues(
    groupBy(
      updates.filter(
        update => isObjectMerge(update) && !writtenOtherwise.has(update.key),
      ),
      update => update.key,
    ),
    getCombinedMerges,
  );
  // They go where the key's first merge was: Onyx takes the keys in the order
  // they first come up.
  const placedKeys = new Set<string>();
  return updates.flatMap(update => {
    const combined = combinedByKey[update.key];
    if (!combined) {
      return [update];
    }
    if (placedKeys.has(update.key)) {
      return [];
    }
    placedKeys.add(update.key);
    return combined;
  });
}

export {withChangesInReplacedObjects, withPatch};
