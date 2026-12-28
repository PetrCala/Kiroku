import {useCallback, useState} from 'react';

/**
 * Where a block stands between its skeleton and its content. `fading` is the
 * one time both are there.
 */
type HandoverPhase = 'loading' | 'fading' | 'done';

type SkeletonHandoverState = {
  phase: HandoverPhase;

  /** For `HandoverSkeleton` to call once it has faded out */
  onFaded: () => void;
};

/**
 * Follows a block from its skeleton to its content. A block that's ready on its
 * first render never showed a skeleton, so it's `done` from the start and
 * nothing fades. If it goes back to loading, the next hand-over fades again.
 */
function useSkeletonHandover(isLoading: boolean): SkeletonHandoverState {
  // Whether there's no skeleton left to fade out.
  const [isGone, setIsGone] = useState(!isLoading);
  // Adjusted during render (React's pattern for state that follows props), so
  // the frame in which the content comes has both. The rest is worked out, as
  // every change of state renders the whole feed.
  if (isLoading && isGone) {
    setIsGone(false);
  }

  // Always the same one: the fade starts over when it changes.
  const onFaded = useCallback(() => setIsGone(true), []);

  let phase: HandoverPhase = isGone ? 'done' : 'fading';
  if (isLoading) {
    phase = 'loading';
  }

  return {phase, onFaded};
}

export default useSkeletonHandover;
export type {HandoverPhase, SkeletonHandoverState};
