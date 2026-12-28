import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import HandoverContent from './HandoverContent';
import HandoverSkeleton from './HandoverSkeleton';
import useSkeletonHandover from './useSkeletonHandover';

type SkeletonHandoverProps = {
  isLoading: boolean;

  /** What stands in for the content. The same size, so that nothing shifts */
  skeleton: ReactNode;

  /** The content. Not mounted while it's loading */
  children: ReactNode;

  /** For the skeleton, which has it until it's gone */
  skeletonTestID?: string;
};

/**
 * Hands a block over from its skeleton to its content in one short cross-fade.
 * Blocks whose `isLoading` ends in the same render fade as one.
 *
 * In a list, where the content is rows, put the parts together there: the
 * skeleton at the end of the list's header and a `HandoverContent` around each
 * row (see `SessionFeed`).
 */
function SkeletonHandover({
  isLoading,
  skeleton,
  children,
  skeletonTestID,
}: SkeletonHandoverProps) {
  const {phase, onFaded} = useSkeletonHandover(isLoading);

  return (
    <View>
      {!isLoading && (
        <HandoverContent phase={phase}>{children}</HandoverContent>
      )}
      {phase !== 'done' && (
        <HandoverSkeleton
          phase={phase}
          onFaded={onFaded}
          testID={skeletonTestID}>
          {skeleton}
        </HandoverSkeleton>
      )}
    </View>
  );
}

SkeletonHandover.displayName = 'SkeletonHandover';

export default SkeletonHandover;
