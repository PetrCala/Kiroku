import React from 'react';
import type {SharedValue} from 'react-native-reanimated';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import {getStepIndex} from './openingTimeline';
import {RecapClockCells} from './RecapClock';
import RecapOpeningPart from './RecapOpeningPart';
import type {RecapOpeningDrive} from './RecapOpeningPart';

/**
 * The clock and the count of the opening. Both change many times a second, at
 * a moment when the app may still be starting, so no change may wait for a
 * render. Every text they'll ever show is drawn once, one over the other in
 * the place the first screen has it, and the opening's time picks the one
 * that's seen. Nothing is measured and nothing moves, so the last text stands
 * exactly where the first screen's does.
 */

const COLON_INDEX = 2;

type LayerProps = {
  /** Which entry of the list is the current one */
  index: SharedValue<number>;

  /** The entries at which this one is seen */
  shownAt: boolean[];

  /** One layer takes up room, in the place the first screen has. The others lie over it. */
  isLaidOut: boolean;

  testID: string;
};

function useLayerStyle({
  index,
  shownAt,
}: Pick<LayerProps, 'index' | 'shownAt'>) {
  return useAnimatedStyle(() => ({
    opacity: shownAt[index.get()] ? 1 : 0,
  }));
}

function ClockDigit({
  digit,
  isNarrow,
  index,
  shownAt,
  isLaidOut,
  testID,
}: LayerProps & {digit: string; isNarrow: boolean}) {
  const styles = useThemeStyles();
  const layerStyle = useLayerStyle({index, shownAt});
  return (
    <Animated.View
      testID={testID}
      style={[!isLaidOut && styles.recapClockDigitLayer, layerStyle]}>
      <Text
        style={[styles.recapClockText, isNarrow && styles.recapClockTextSmall]}>
        {digit}
      </Text>
    </Animated.View>
  );
}

type RecapOpeningClockProps = {
  drive: RecapOpeningDrive;

  /** Whether the recap is a narrow one, where the clock is smaller */
  isNarrow: boolean;
};

/** The clock while it runs back to the first drink. */
function RecapOpeningClock({drive, isNarrow}: RecapOpeningClockProps) {
  const styles = useThemeStyles();
  const {time, timeline} = drive;
  const {clockTexts, clockStarts} = timeline;
  const index = useDerivedValue(() => getStepIndex(time.get(), clockStarts));
  const lastText = clockTexts.at(-1) ?? '';

  return (
    <RecapOpeningPart part="clock" drive={drive}>
      <RecapClockCells
        isNarrow={isNarrow}
        renderCell={cell => {
          if (cell === COLON_INDEX) {
            return (
              <Text
                style={[
                  styles.recapClockText,
                  isNarrow && styles.recapClockTextSmall,
                ]}>
                {lastText.charAt(cell)}
              </Text>
            );
          }
          // The digits this place ever shows. The first screen's comes first.
          const digits = [
            ...new Set(
              [lastText, ...clockTexts].map(text => text.charAt(cell)),
            ),
          ];
          return digits.map((digit, order) => (
            <ClockDigit
              key={digit}
              digit={digit}
              isNarrow={isNarrow}
              index={index}
              shownAt={clockTexts.map(text => text.charAt(cell) === digit)}
              isLaidOut={order === 0}
              testID={`recap-opening-digit-${cell}-${digit}`}
            />
          ));
        }}
      />
    </RecapOpeningPart>
  );
}

function CountText({
  text,
  index,
  shownAt,
  isLaidOut,
  testID,
}: LayerProps & {text: string}) {
  const styles = useThemeStyles();
  const layerStyle = useLayerStyle({index, shownAt});
  return (
    <Animated.View
      testID={testID}
      style={[!isLaidOut && styles.recapCueCountLayer, layerStyle]}>
      <Text
        numberOfLines={isLaidOut ? undefined : 1}
        style={[styles.recapNote, styles.recapCueLine]}>
        {text}
      </Text>
    </Animated.View>
  );
}

type RecapOpeningCountProps = {
  drive: RecapOpeningDrive;

  /**
   * What the line says at each of the timeline's `counts`: "2 drinks logged".
   * The last one is the first screen's line.
   */
  texts: string[];
};

/** The line under the clock, counting the drinks as the clock passes them. */
function RecapOpeningCount({drive, texts}: RecapOpeningCountProps) {
  const {time, timeline} = drive;
  const {countStarts} = timeline;
  const index = useDerivedValue(() => getStepIndex(time.get(), countStarts));
  const last = texts.length - 1;

  return (
    <RecapOpeningPart part="count" drive={drive}>
      {texts.map((text, own) => (
        <CountText
          // The texts of a night don't change places.
          // eslint-disable-next-line react/no-array-index-key
          key={own}
          text={text}
          index={index}
          shownAt={texts.map((_, other) => other === own)}
          isLaidOut={own === last}
          testID={`recap-opening-count-${own}`}
        />
      ))}
    </RecapOpeningPart>
  );
}

RecapOpeningClock.displayName = 'RecapOpeningClock';
RecapOpeningCount.displayName = 'RecapOpeningCount';

export {RecapOpeningClock, RecapOpeningCount};
export type {RecapOpeningClockProps, RecapOpeningCountProps};
