import {useState} from 'react';
import type {LayoutChangeEvent} from 'react-native';
import useWindowDimensions from '@hooks/useWindowDimensions';

/** What a card takes from the width of the screen: its margins and insets. */
const CARD_CHROME_WIDTH = (12 + 14) * 2;

/**
 * The width a chart inside a card can fill. Worked out from the window, so the
 * chart is there in the first frame, and put right by the first layout where
 * the screen is narrower than the window.
 *
 * @param chromeWidth What stands beside the chart, left and right together
 */
function useChartWidth(
  chromeWidth = CARD_CHROME_WIDTH,
): [number, (event: LayoutChangeEvent) => void] {
  const {windowWidth} = useWindowDimensions();
  const [measured, setMeasured] = useState<{
    windowWidth: number;
    width: number;
  }>();

  const onLayout = ({nativeEvent}: LayoutChangeEvent) => {
    const width = Math.floor(nativeEvent.layout.width);
    if (width <= 0) {
      // A frozen or hidden tab lays out at nothing.
      return;
    }
    setMeasured(current =>
      current?.width === width && current.windowWidth === windowWidth
        ? current
        : {windowWidth, width},
    );
  };

  const width =
    measured?.windowWidth === windowWidth
      ? measured.width
      : windowWidth - chromeWidth;
  return [width, onLayout];
}

export default useChartWidth;
