import {useEffect, useState} from 'react';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

const MINUTE = 60 * 1000;

/**
 * The current time in milliseconds for things that count in minutes. It moves
 * on once a minute while `isActive`, and right away when that turns on. For a
 * clock with seconds see `useCurrentTime`.
 */
function useNow(isActive: boolean): Timestamp {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isActive) {
      return;
    }
    const tick = () => setNow(Date.now());
    tick();
    const clock = setInterval(tick, MINUTE);
    return () => clearInterval(clock);
  }, [isActive]);

  return now;
}

export default useNow;
