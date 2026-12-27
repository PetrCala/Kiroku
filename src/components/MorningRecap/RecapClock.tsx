import React, {useEffect} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

/** Digits are different widths, and a clock that changes must not wobble. */
const DIGIT_WIDTH_RATIO = 0.6;
const COLON_WIDTH_RATIO = 0.3;
const COLON_INDEX = 2;
const CELL_INDEXES = [0, 1, 2, 3, 4];

const TICK_MS = 300;
const TICK_START_OPACITY = 0.45;
const TICK_RISE = 6;

type RecapClockCellsProps = {
  /** Whether the recap is a narrow one, where the clock is smaller */
  isNarrow: boolean;

  /** What stands in each of the five places of "19:35" */
  renderCell: (index: number) => ReactNode;
};

/**
 * The five places of the clock, each as wide as it always is. A clock that
 * runs fills them on its own.
 */
function RecapClockCells({isNarrow, renderCell}: RecapClockCellsProps) {
  const styles = useThemeStyles();
  const fontSize = isNarrow
    ? variables.recapClockFontSizeSmall
    : variables.recapClockFontSize;

  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.recapClock}>
      {CELL_INDEXES.map(index => (
        <View
          key={index}
          style={styles.recapClockCell(
            fontSize *
              (index === COLON_INDEX ? COLON_WIDTH_RATIO : DIGIT_WIDTH_RATIO),
          )}>
          {renderCell(index)}
        </View>
      ))}
    </View>
  );
}

type RecapClockProps = {
  /** "19:35" */
  time: string;

  isNarrow: boolean;

  /** While the night plays, each new time comes in with a small tick */
  isTicking: boolean;
};

function Tick({children}: {children: ReactNode}) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(1, {duration: TICK_MS}));
  }, [progress]);
  const style = useAnimatedStyle(() => ({
    opacity: TICK_START_OPACITY + (1 - TICK_START_OPACITY) * progress.get(),
    transform: [{translateY: TICK_RISE * (1 - progress.get())}],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * The time of a moment of the night. Hidden from screen readers, which would
 * read it digit by digit: the heading under it says the time.
 */
function RecapClock({time, isNarrow, isTicking}: RecapClockProps) {
  const styles = useThemeStyles();
  const cells = (
    <RecapClockCells
      isNarrow={isNarrow}
      renderCell={index => (
        <Text
          style={[
            styles.recapClockText,
            isNarrow && styles.recapClockTextSmall,
          ]}>
          {time.charAt(index)}
        </Text>
      )}
    />
  );
  return isTicking ? <Tick key={time}>{cells}</Tick> : cells;
}

RecapClock.displayName = 'RecapClock';

export default RecapClock;
export {RecapClockCells};
export type {RecapClockCellsProps, RecapClockProps};
