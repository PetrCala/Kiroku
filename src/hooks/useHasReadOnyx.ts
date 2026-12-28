import {useEffect, useState} from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';

/**
 * Whether these keys have been read, so that one without a value really has none.
 *
 * `status` of `useOnyx` can't always tell. When a key is emptied while something
 * else in the app follows it, every hook that mounts later says `loading` for as
 * long as the key stays empty. Its callback still comes, and that's what counts
 * here.
 *
 * Call it after the component's own `useOnyx`: the callbacks come in the order of
 * the hooks, so what those hold is read by then too.
 *
 * @param keys - The same array on every render
 */
function useHasReadOnyx(keys: readonly OnyxKey[]): boolean {
  const [readKeys, setReadKeys] = useState<readonly OnyxKey[]>();

  useEffect(() => {
    const unread = new Set(keys);
    const connections = keys.map(key =>
      Onyx.connectWithoutView({
        key,
        callback: () => {
          // It comes with every later change as well.
          if (!unread.delete(key) || unread.size > 0) {
            return;
          }
          setReadKeys(keys);
        },
      }),
    );
    return () => connections.forEach(connection => Onyx.disconnect(connection));
  }, [keys]);

  return keys.length === 0 || readKeys === keys;
}

export default useHasReadOnyx;
