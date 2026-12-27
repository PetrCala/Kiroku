import {useState} from 'react';

/** The way out the recap is on: it fades, and then this runs. */
type RecapExit = {then: () => void};

type UseRecapExit = {
  /** Set once the recap is closing. For the frame, which fades and runs it. */
  exit: RecapExit | undefined;

  /**
   * Fade the recap out, then navigate. The first call counts: whatever is
   * tapped while it fades changes nothing.
   */
  close: (then: () => void) => void;
};

function useRecapExit(): UseRecapExit {
  const [exit, setExit] = useState<RecapExit>();
  return {
    exit,
    close: then => setExit(current => current ?? {then}),
  };
}

export default useRecapExit;
export type {RecapExit, UseRecapExit};
