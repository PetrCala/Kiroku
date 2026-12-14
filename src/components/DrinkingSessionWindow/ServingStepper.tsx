import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

const STEP_ICON_SIZE = 18;

type ServingStepperProps = {
  /** What the stepper changes, e.g. "Size" */
  label: string;

  /** The value it is on, ready to show */
  value: string;

  /** What the minus button does, for a screen reader */
  decreaseLabel: string;

  /** What the plus button does, for a screen reader */
  increaseLabel: string;

  /** Step down. Left out when the value is already the smallest. */
  onDecrease?: () => void;

  /** Step up. Left out when the value is already the largest. */
  onIncrease?: () => void;

  /** Prefix of the test ids of the value and the two buttons */
  testID: string;
};

/**
 * One of a serving's two dimensions as a value between a minus and a plus.
 * Each press moves one step and applies at once; nothing has to be confirmed.
 */
function ServingStepper({
  label,
  value,
  decreaseLabel,
  increaseLabel,
  onDecrease,
  onIncrease,
  testID,
}: ServingStepperProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <View style={styles.servingStepper}>
      <Text style={styles.servingStepperLabel} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.servingStepperRow}>
        <PressableWithFeedback
          accessibilityLabel={decreaseLabel}
          accessibilityRole={CONST.ROLE.BUTTON}
          disabled={!onDecrease}
          onPress={onDecrease}
          style={[
            styles.servingStepperButton,
            !onDecrease && styles.servingStepperButtonDisabled,
          ]}
          testID={`${testID}-less`}>
          <Icon
            src={KirokuIcons.Minus}
            width={STEP_ICON_SIZE}
            height={STEP_ICON_SIZE}
            fill={theme.text}
          />
        </PressableWithFeedback>
        <Text
          style={styles.servingStepperValue}
          numberOfLines={1}
          testID={`${testID}-value`}>
          {value}
        </Text>
        <PressableWithFeedback
          accessibilityLabel={increaseLabel}
          accessibilityRole={CONST.ROLE.BUTTON}
          disabled={!onIncrease}
          onPress={onIncrease}
          style={[
            styles.servingStepperButton,
            !onIncrease && styles.servingStepperButtonDisabled,
          ]}
          testID={`${testID}-more`}>
          <Icon
            src={KirokuIcons.Plus}
            width={STEP_ICON_SIZE}
            height={STEP_ICON_SIZE}
            fill={theme.text}
          />
        </PressableWithFeedback>
      </View>
    </View>
  );
}

ServingStepper.displayName = 'ServingStepper';

export default ServingStepper;
export type {ServingStepperProps};
