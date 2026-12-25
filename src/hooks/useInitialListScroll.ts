import type {FlashListRef} from '@shopify/flash-list';
import type {RefObject} from 'react';
import {useCallback, useEffect, useRef} from 'react';

/** Where a list opens. */
type ListLanding =
  /** At this row. `viewPosition` as in `scrollToIndex`: 0 is the top edge */
  | {index: number; viewPosition?: number}
  /** Not known yet: the row it should open at may still be loading */
  | 'waiting'
  /** There are no rows, so there's nothing to scroll to */
  | 'empty';

type UseInitialListScrollParams<TItem> = {
  listRef: RefObject<FlashListRef<TItem> | null>;

  /** Has to keep its identity while it stays the same */
  landing: ListLanding;

  /** Called once the list is where it should be, so it can be shown */
  onReady?: () => void;
};

/**
 * Opens a list somewhere other than at its top, once, and says when it's there.
 *
 * FlashList v2 renders nothing on its first cycle: it measures itself and its
 * rows, then fires `onLoad`. Only after that are the real row heights known. A
 * scroll applied earlier runs against v2's 200px-per-row default estimate,
 * lands at the wrong offset, and on Android leaves the list blank until a manual
 * scroll re-engages the renderer. From `onLoad` on, `scrollToIndex` steps
 * toward the row and measures on the way, so it lands precisely. Keep the list
 * invisible until `onReady`, or the user sees it jump.
 *
 * @returns what to pass to the list as `onLoad`
 */
function useInitialListScroll<TItem>({
  listRef,
  landing,
  onReady,
}: UseInitialListScrollParams<TItem>): () => void {
  const hasLandedRef = useRef(false);
  const hasLoadedRef = useRef(false);

  // Safe to call at any time: it lands once, and not before it can.
  const land = useCallback(() => {
    if (hasLandedRef.current || landing === 'waiting') {
      return;
    }
    // FlashList v2 doesn't fire `onLoad` without rows, so waiting for it here
    // would hold the screen on its skeleton for good.
    if (landing === 'empty') {
      hasLandedRef.current = true;
      onReady?.();
      return;
    }
    if (!hasLoadedRef.current) {
      return;
    }
    hasLandedRef.current = true;
    const reveal = () => onReady?.();
    const list = listRef.current;
    if (!list) {
      reveal();
      return;
    }
    list
      .scrollToIndex({
        index: landing.index,
        animated: false,
        viewPosition: landing.viewPosition,
      })
      .then(reveal, reveal);
  }, [landing, listRef, onReady]);

  // Older rows that arrive can bring the one to open at.
  useEffect(() => {
    land();
  }, [land]);

  return useCallback(() => {
    hasLoadedRef.current = true;
    land();
  }, [land]);
}

export default useInitialListScroll;
export type {ListLanding};
