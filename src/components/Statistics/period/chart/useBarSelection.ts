import {useState} from 'react';
import type {SelectBar} from './ChartTouchArea';

/**
 * Which bar of a card's chart is selected. The card keeps it, and not the
 * screen, so that a finger moving over the bars draws one card.
 *
 * @param chartKey Names the bars the selection is made on. Other bars let go of
 *   it for good, so it isn't back when the first ones are.
 */
function useBarSelection(
  chartKey: string,
  count: number,
): [number | null, SelectBar] {
  const [selection, setSelection] = useState<{
    chartKey: string;
    index: number | null;
  }>({chartKey, index: null});

  const isCurrent = selection.chartKey === chartKey;
  // While rendering and not in an effect, so no frame shows the old bar.
  if (!isCurrent) {
    setSelection({chartKey, index: null});
  }
  const selectedIndex =
    isCurrent && selection.index !== null && selection.index < count
      ? selection.index
      : null;

  const onSelect: SelectBar = update => {
    setSelection(previous => {
      // A touch that began on bars that have gone since.
      if (previous.chartKey !== chartKey) {
        return previous;
      }
      const index =
        typeof update === 'function' ? update(previous.index) : update;
      // The same object for the same bar: a drag reports every pixel.
      return previous.index === index ? previous : {chartKey, index};
    });
  };

  return [selectedIndex, onSelect];
}

export default useBarSelection;
