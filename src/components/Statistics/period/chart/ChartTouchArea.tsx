import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import type {AccessibilityActionEvent} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import useLocalize from '@hooks/useLocalize';
import {getBarIndexAt} from './geometry';

/** A drag reads the chart once it has moved this far sideways... */
const SCRUB_START_DISTANCE = 6;
/** ...unless it moved this far up or down first, which scrolls the screen. */
const SCROLL_START_DISTANCE = 10;

/** Picks a bar, or none. The function form gets the bar that's selected now. */
type SelectBar = (
  update: number | null | ((current: number | null) => number | null),
) => void;

type ChartTouchAreaProps = {
  /** How many slots share the plot, empty ones included. */
  count: number;

  /** The first and last slot that hold something to read. */
  firstIndex: number;
  lastIndex: number;

  /** Width of the plot, which starts at the area's left edge. */
  plotWidth: number;

  /** How many slots one step of the keyboard or the screen reader takes. */
  stepSize?: number;

  selectedIndex: number | null;
  onSelect: SelectBar;

  /** What the chart says, as a full sentence. */
  accessibilityLabel: string;

  /** The selected bar in words. With none selected the chart says that. */
  valueText: string | undefined;

  testID: string;
  children: ReactNode;
};

/**
 * Makes a chart readable by touch, mouse, keyboard and screen reader alike: one
 * element that steps through its bars. A tap or a sideways drag picks the bar
 * whose column is under the finger, tapping it again lets go, and a drag that
 * starts up or down stays the screen's scroll.
 */
function ChartTouchArea({
  count,
  firstIndex,
  lastIndex,
  plotWidth,
  stepSize = 1,
  selectedIndex,
  onSelect,
  accessibilityLabel,
  valueText,
  testID,
  children,
}: ChartTouchAreaProps) {
  const {translate} = useLocalize();
  const isReadable = lastIndex >= firstIndex && count > 0;

  const getIndex = (x: number) =>
    Math.max(
      firstIndex,
      Math.min(lastIndex, getBarIndexAt(x, count, plotWidth)),
    );

  // Neither callback reads the selection, so a drag across the whole chart
  // never rebuilds the gesture it runs on.
  const scrub = Gesture.Pan()
    .withTestId(`${testID}-scrub`)
    .enabled(isReadable)
    .runOnJS(true)
    .activeOffsetX([-SCRUB_START_DISTANCE, SCRUB_START_DISTANCE])
    .failOffsetY([-SCROLL_START_DISTANCE, SCROLL_START_DISTANCE])
    .onStart(event => onSelect(getIndex(event.x)))
    .onUpdate(event => onSelect(getIndex(event.x)));
  const tap = Gesture.Tap()
    .withTestId(`${testID}-tap`)
    .enabled(isReadable)
    .runOnJS(true)
    // Not every flick up or down is taken by a scroll: the content can be too
    // short for one, and a mouse doesn't scroll by dragging.
    .maxDistance(SCROLL_START_DISTANCE)
    .onEnd((event, isSuccessful) => {
      if (!isSuccessful) {
        return;
      }
      const index = getIndex(event.x);
      onSelect(current => (current === index ? null : index));
    });

  const step = (by: 1 | -1) => {
    if (!isReadable) {
      return;
    }
    onSelect(current => {
      if (current === null) {
        return by === 1 ? firstIndex : lastIndex;
      }
      return Math.max(firstIndex, Math.min(lastIndex, current + by * stepSize));
    });
  };

  const onAccessibilityAction = ({nativeEvent}: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'increment') {
      step(1);
    } else if (nativeEvent.actionName === 'decrement') {
      step(-1);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        step(1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        step(-1);
        break;
      case 'Home':
        onSelect(firstIndex);
        break;
      case 'End':
        onSelect(lastIndex);
        break;
      case 'Escape':
        onSelect(null);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <GestureDetector
      gesture={Gesture.Exclusive(scrub, tap)}
      touchAction="pan-y">
      <View
        accessible
        accessibilityRole={isReadable ? 'adjustable' : 'image'}
        accessibilityLabel={accessibilityLabel}
        accessibilityActions={
          isReadable ? [{name: 'increment'}, {name: 'decrement'}] : undefined
        }
        onAccessibilityAction={onAccessibilityAction}
        aria-valuemin={isReadable ? firstIndex : undefined}
        aria-valuemax={isReadable ? lastIndex : undefined}
        aria-valuenow={isReadable ? (selectedIndex ?? lastIndex) : undefined}
        // Never without one while there's a value: a screen reader would read the
        // bar's number instead, on iOS as a percentage.
        aria-valuetext={
          isReadable
            ? (valueText ?? translate('periodStatistics.nothingSelected'))
            : undefined
        }
        tabIndex={isReadable ? 0 : -1}
        onKeyDown={onKeyDown}
        testID={testID}>
        {children}
      </View>
    </GestureDetector>
  );
}

ChartTouchArea.displayName = 'ChartTouchArea';

export default ChartTouchArea;
export type {ChartTouchAreaProps, SelectBar};
