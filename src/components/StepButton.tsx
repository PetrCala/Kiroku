import React from 'react';
import useHoldToRepeat from '@hooks/useHoldToRepeat';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type IconAsset from '@src/types/utils/IconAsset';
import Icon from './Icon';
import {PressableWithFeedback} from './Pressable';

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

  /** Whether the button is a little narrower, to leave the value its room */
  isNarrow?: boolean;

  testID: string;
};

/** Minus or plus: one step on a press, and more while it is held. */
function StepButton({
  icon,
  accessibilityLabel,
  onStep,
  isNarrow = false,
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
        styles.stepButton,
        isNarrow && styles.stepButtonNarrow,
        !onStep && styles.stepButtonDisabled,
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

StepButton.displayName = 'StepButton';

export default StepButton;
