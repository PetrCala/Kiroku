import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useHoldToRepeat from '@hooks/useHoldToRepeat';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type IconAsset from '@src/types/utils/IconAsset';
import ServingField from './ServingField';
import type {ServingFieldProps} from './ServingField';

const STEP_ICON_SIZE = 18;
const STEP_BUTTON_SIZE = {
  width: variables.touchTargetSize,
  height: variables.touchTargetSize,
};
const NARROW_STEP_BUTTON_SIZE = {
  ...STEP_BUTTON_SIZE,
  width: variables.servingStepperButtonNarrowWidth,
};

type StepButtonProps = {
  icon: IconAsset;
  accessibilityLabel: string;

  /** Move one step. Left out when there is none further this way. */
  onStep?: () => void;

  isNarrow: boolean;

  testID: string;
};

type ServingStepperProps = Pick<
  ServingFieldProps,
  'value' | 'number' | 'typing'
> & {
  /** What the stepper changes, e.g. "Size" */
  label: string;

  /** What the value does when pressed, for a screen reader */
  valueLabel: string;

  /** What the minus button does, for a screen reader */
  decreaseLabel: string;

  /** What the plus button does, for a screen reader */
  increaseLabel: string;

  /** Step down. Left out when the value is already the smallest. */
  onDecrease?: () => void;

  /** Step up. Left out when the value is already the largest. */
  onIncrease?: () => void;

  /** Open the number pad for the value, or close it */
  onValuePress: () => void;

  /** Whether the buttons are a little narrower, to leave the value its room */
  isNarrow?: boolean;

  /** Prefix of the test ids of the value and the two buttons */
  testID: string;
};

/** Minus or plus: one step on a press, and more while it is held. */
function StepButton({
  icon,
  accessibilityLabel,
  onStep,
  isNarrow,
  testID,
}: StepButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {isDisabled, pressableProps} = useHoldToRepeat(
    onStep,
    isNarrow ? NARROW_STEP_BUTTON_SIZE : STEP_BUTTON_SIZE,
  );

  return (
    <PressableWithFeedback
      // eslint-disable-next-line react/jsx-props-no-spreading -- the hook's handlers belong together
      {...pressableProps}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={CONST.ROLE.BUTTON}
      disabled={isDisabled}
      style={[
        styles.servingStepperButton,
        isNarrow && styles.servingStepperButtonNarrow,
        !onStep && styles.servingStepperButtonDisabled,
      ]}
      testID={testID}>
      <Icon
        src={icon}
        width={STEP_ICON_SIZE}
        height={STEP_ICON_SIZE}
        fill={theme.text}
      />
    </PressableWithFeedback>
  );
}

/**
 * One of a serving's two dimensions as a value between a minus and a plus.
 * Each press moves one step and applies at once; nothing has to be confirmed.
 * Holding a button keeps stepping, and the value itself is a field that opens
 * the number pad for anything between two steps.
 *
 * Give it the drink type as its `key`, so a button still held when the type
 * changes stops there.
 */
function ServingStepper({
  label,
  value,
  number,
  typing,
  valueLabel,
  decreaseLabel,
  increaseLabel,
  onDecrease,
  onIncrease,
  onValuePress,
  isNarrow = false,
  testID,
}: ServingStepperProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.servingStepper}>
      <Text style={styles.microCapsLabel} numberOfLines={1}>
        {label}
      </Text>
      <View
        style={[
          styles.servingStepperRow,
          isNarrow && styles.servingStepperRowNarrow,
        ]}>
        <StepButton
          icon={KirokuIcons.Minus}
          accessibilityLabel={decreaseLabel}
          onStep={onDecrease}
          isNarrow={isNarrow}
          testID={`${testID}-less`}
        />
        <ServingField
          value={value}
          number={number}
          typing={typing}
          accessibilityLabel={valueLabel}
          onPress={onValuePress}
          testID={`${testID}-value`}
        />
        <StepButton
          icon={KirokuIcons.Plus}
          accessibilityLabel={increaseLabel}
          onStep={onIncrease}
          isNarrow={isNarrow}
          testID={`${testID}-more`}
        />
      </View>
    </View>
  );
}

StepButton.displayName = 'StepButton';
ServingStepper.displayName = 'ServingStepper';

export default ServingStepper;
export type {ServingStepperProps};
