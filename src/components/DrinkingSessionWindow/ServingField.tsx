import React, {useEffect, useState} from 'react';
import {View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {DECIMAL_MARK} from '@libs/ServingInput';
import type {ServingValueFormat, TypedText} from '@libs/ServingInput';
import variables from '@styles/variables';
import CONST from '@src/CONST';

/** The caret shows for this long and is gone for as long. */
const CARET_BLINK_MS = 500;
const OPEN_FILL_OPACITY = 0.08;
const SELECTION_OPACITY = 0.32;

/** The field's borders at their thickest and a little air, both sides. */
const EDGES_WIDTH = 5;
/** How wide the characters of a value are in the bold font, in font sizes. */
const CHARACTER_WIDTHS = new Map([
  ['.', 0.23],
  [',', 0.24],
  [' ', 0.25],
  ['\u00a0', 0.25],
  ['%', 0.9],
  ['l', 0.28],
  ['m', 0.86],
]);
const DIGIT_WIDTH = 0.584;

type ServingFieldTyping = {
  /** What is typed so far; `null` while the value is still selected */
  text: TypedText;

  /** Whether the text is no value the field can take: empty or out of range */
  isUnfinished: boolean;

  /** How the language writes the value, for the parts around the caret */
  format: ServingValueFormat;
};

type ServingFieldProps = {
  /** The value with its unit, ready to show */
  value: string;

  /** The value alone, which is what a key replaces */
  number: number;

  /** What the field sets and is on, for a screen reader */
  accessibilityLabel: string;

  /** Set while the number pad is open for this value */
  typing?: ServingFieldTyping;

  /** Open the number pad for this value, or close it */
  onPress: () => void;

  testID: string;
};

/**
 * The largest size, up to the usual one, at which `label` fits on one line:
 * "1000 ml" does not on a small phone. It is worked out from the characters
 * and not measured, so the text never shows at one size and jumps to another.
 */
function getFieldFontSize(label: string, room: number): number {
  const labelWidth = [...label].reduce(
    (sum, character) => sum + (CHARACTER_WIDTHS.get(character) ?? DIGIT_WIDTH),
    0,
  );
  return Math.max(
    variables.fontSizeExtraSmall,
    Math.min(variables.fontSizeLarge, Math.floor(room / labelWidth)),
  );
}

function Caret() {
  const styles = useThemeStyles();
  const isMotionReduced = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (isMotionReduced) {
      return undefined;
    }
    opacity.set(
      withRepeat(
        withSequence(
          withDelay(CARET_BLINK_MS, withTiming(0, {duration: 0})),
          withDelay(CARET_BLINK_MS, withTiming(1, {duration: 0})),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(opacity);
  }, [isMotionReduced, opacity]);
  const blinkStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));

  return <Animated.View style={[styles.servingFieldCaret, blinkStyle]} />;
}

/**
 * The value between a stepper's minus and plus, as a field: tapping it opens
 * the number pad for it (`ServingPad`). While the pad is open the field shows
 * what is typed, with a highlight behind a value the next key will replace.
 */
function ServingField({
  value,
  number,
  accessibilityLabel,
  typing,
  onPress,
  testID,
}: ServingFieldProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const [width, setWidth] = useState<number>();

  const isUnfinished = !!typing?.isUnfinished;
  const shownNumber = (typing?.text ?? String(number)).replace(
    DECIMAL_MARK,
    typing?.format.decimalMark ?? DECIMAL_MARK,
  );
  const isSelected = typing?.text === null;
  // The caret is as wide as the space some languages put before the unit, and
  // stands in for it. The text is then as wide as it was before the first key.
  const after = typing?.format.after ?? '';
  const unit = isSelected ? after : after.trimStart();
  const label = typing
    ? `${typing.format.before}${shownNumber}${isSelected ? '' : ' '}${unit}`
    : value;
  const textStyle = [
    styles.servingFieldText,
    isUnfinished && styles.servingFieldTextUnfinished,
    StyleUtils.getFontSizeStyle(
      width === undefined
        ? variables.fontSizeLarge
        : getFieldFontSize(label, width - EDGES_WIDTH),
    ),
  ];

  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={CONST.ROLE.BUTTON}
      aria-expanded={!!typing}
      onPress={onPress}
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
      wrapperStyle={styles.flex1}
      style={[
        styles.servingField,
        !!typing && styles.servingFieldOpen,
        !!typing &&
          StyleUtils.getBackgroundColorWithOpacityStyle(
            theme.success,
            OPEN_FILL_OPACITY,
          ),
        isUnfinished && styles.servingFieldUnfinished,
      ]}
      testID={testID}>
      {typing ? (
        <>
          {!!typing.format.before && (
            <Text style={textStyle}>{typing.format.before}</Text>
          )}
          {isSelected ? (
            <View
              style={[
                styles.servingFieldSelection,
                StyleUtils.getBackgroundColorWithOpacityStyle(
                  theme.success,
                  SELECTION_OPACITY,
                ),
              ]}
              testID={`${testID}-selected`}>
              <Text style={textStyle}>{shownNumber}</Text>
            </View>
          ) : (
            <>
              {!!shownNumber && <Text style={textStyle}>{shownNumber}</Text>}
              <Caret />
            </>
          )}
          <Text style={textStyle}>{unit}</Text>
        </>
      ) : (
        <Text style={textStyle} numberOfLines={1}>
          {value}
        </Text>
      )}
    </PressableWithFeedback>
  );
}

ServingField.displayName = 'ServingField';

export default ServingField;
export {getFieldFontSize};
export type {ServingFieldProps, ServingFieldTyping};
