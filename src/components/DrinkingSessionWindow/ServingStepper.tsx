import React from 'react';
import {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import StepButton from '@components/StepButton';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import ServingField from './ServingField';
import type {ServingFieldProps} from './ServingField';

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

ServingStepper.displayName = 'ServingStepper';

export default ServingStepper;
export type {ServingStepperProps};
