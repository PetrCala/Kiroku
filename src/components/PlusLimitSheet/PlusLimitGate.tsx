import React, {useEffect, useRef} from 'react';
import PlusLimitSheet from '.';
import type {PlusLimitSheetState} from './usePlusLimitSheet';

/** The plan's page has to be gone before anything opens in its place. */
const GO_ON_DELAY_MS = 400;

type PlusLimitGateProps<T> = {
  /** From `usePlusLimitSheet` */
  sheet: PlusLimitSheetState<T>;

  /**
   * Do what they wanted when they ran into the limit. It runs by itself when
   * they come back from the plan's page with Plus
   */
  onGoOn: (what: T) => void;
};

/**
 * The limit's sheet on a screen, and what happens after it. Render it once,
 * anywhere on the screen, with what `usePlusLimitSheet` gave.
 */
function PlusLimitGate<T>({sheet, onGoOn}: PlusLimitGateProps<T>) {
  const {feature, limit, isVisible, granted, onClose, onSeePlus, onGranted} =
    sheet;

  // What it does then, and not what it did when the wait began.
  const goOnRef = useRef(() => {});
  useEffect(() => {
    goOnRef.current = () => {
      if (!granted) {
        return;
      }
      onGranted();
      onGoOn(granted.what);
    };
  }, [granted, onGranted, onGoOn]);

  const isGranted = !!granted;
  useEffect(() => {
    if (!isGranted) {
      return;
    }
    const timer = setTimeout(() => goOnRef.current(), GO_ON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isGranted]);

  if (limit === undefined) {
    return null;
  }
  return (
    <PlusLimitSheet
      feature={feature}
      limit={limit}
      isVisible={isVisible}
      onClose={onClose}
      onSeePlus={onSeePlus}
    />
  );
}

PlusLimitGate.displayName = 'PlusLimitGate';

export default PlusLimitGate;
