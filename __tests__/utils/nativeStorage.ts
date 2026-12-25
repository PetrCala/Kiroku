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

/**
 * Starts following what iOS and Android store under `key`, and returns a
 * function that gives it. The storage mock merges the way the cache does, so it
 * can't show where the two part.
 *
 * Mirrors `SQLiteProvider.multiMerge`: the whole change goes in as one
 * `JSON_PATCH`, then each object that followed a `null` as a `JSON_REPLACE`,
 * which does nothing for a path that isn't there.
 */
function followNativeStorage(key: OnyxKey): () => unknown {
  const before: unknown = cloneDeep(StorageMock.getMockStore()[key]);
  jest.mocked(StorageMock.mergeItem).mockClear();
  return () =>
    jest
      .mocked(StorageMock.mergeItem)
      .mock.calls.filter(([mergedKey]) => mergedKey === key)
      .reduce<unknown>((stored, [, change, replaceNullPatches]) => {
        const patched = jsonPatch(
          stored,
          JSON.parse(
            JSON.stringify(change, (field: string, value: unknown) =>
              field.startsWith('ONYX_INTERNALS__') ? undefined : value,
            ),
          ),
        ) as Record<string, unknown>;
        replaceNullPatches?.forEach(([path, value]) => {
          if (has(patched, path)) {
            set(patched, path, JSON.parse(JSON.stringify(value)));
          }
        });
        return patched;
      }, before);
}

export default followNativeStorage;
