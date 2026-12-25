import cloneDeep from 'lodash/cloneDeep';
import has from 'lodash/has';
import set from 'lodash/set';
import type {OnyxKey} from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';

/** What SQLite's `JSON_PATCH` makes of `target`: a `null` removes. */
function jsonPatch(target: unknown, patch: unknown): unknown {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return patch;
  }
  const result: Record<string, unknown> =
    target && typeof target === 'object' && !Array.isArray(target)
      ? {...target}
      : {};
  Object.entries(patch).forEach(([key, value]) => {
    if (value === null) {
      delete result[key];
    } else {
      result[key] = jsonPatch(result[key], value);
    }
  });
  return result;
}

/** A merge as Onyx hands it to storage: the key, the change, what to replace. */
type StorageMerge = [
  key: OnyxKey,
  change: unknown,
  replaceNullPatches?: Array<[path: string[], value: unknown]>,
];

/**
 * What iOS and Android store for a key after a merge.
 *
 * Mirrors `SQLiteProvider.multiMerge`: the whole change goes in as one
 * `JSON_PATCH`, then each object that followed a `null` as a `JSON_REPLACE`,
 * which does nothing for a path that isn't there. A key that isn't stored yet
 * has nothing to patch: the change is inserted as it is, with its `null`s.
 */
function mergeOnNative(
  stored: unknown,
  [, change, replaceNullPatches]: StorageMerge,
): unknown {
  const inserted: unknown = JSON.parse(
    JSON.stringify(change, (field: string, value: unknown) =>
      field.startsWith('ONYX_INTERNALS__') ? undefined : value,
    ),
  );
  const patched = (
    stored === undefined ? inserted : jsonPatch(stored, inserted)
  ) as Record<string, unknown>;
  replaceNullPatches?.forEach(([path, value]) => {
    if (has(patched, path)) {
      set(patched, path, JSON.parse(JSON.stringify(value)));
    }
  });
  return patched;
}

/**
 * Starts following what iOS and Android store under `key`, and returns a
 * function that gives it. The storage mock merges the way the cache does, so it
 * can't show where the two part.
 */
function followNativeStorage(key: OnyxKey): () => unknown {
  const before: unknown = cloneDeep(StorageMock.getMockStore()[key]);
  jest.mocked(StorageMock.mergeItem).mockClear();
  return () =>
    jest
      .mocked(StorageMock.mergeItem)
      .mock.calls.filter(([mergedKey]) => mergedKey === key)
      .reduce<unknown>(mergeOnNative, before);
}

/**
 * From now on the storage mock itself keeps what iOS and Android would, so that
 * a restarted app reads that back.
 */
function storeLikeNative(): void {
  const merge = (...args: StorageMerge) => {
    const [key] = args;
    return StorageMock.setItem(
      key,
      mergeOnNative(StorageMock.getMockStore()[key], args),
    );
  };
  jest.mocked(StorageMock.mergeItem).mockImplementation(merge);
  jest.mocked(StorageMock.multiMerge).mockImplementation(async pairs => {
    await Promise.all(pairs.map(pair => merge(...(pair as StorageMerge))));
  });
}

export default followNativeStorage;
export {storeLikeNative};
