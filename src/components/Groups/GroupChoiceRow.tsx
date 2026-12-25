import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import SelectCircle from '@components/SelectCircle';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type GroupChoiceRowProps = {
  title: string;

  /** Under the title, if there's more to say */
  detail?: string;

  /** Whether the detail is what the choice is about, and so never cut */
  isDetailWhole?: boolean;

  /** In front of the texts, such as a photo */
  children?: ReactNode;

  isPicked: boolean;

  /** For the moment only, while another choice is on its way */
  isDisabled?: boolean;

  /** Whether it can't be picked as things are, which can be seen as well */
  isUnavailable?: boolean;
  onPick: () => void;
  testID: string;
};

/** One of several things to pick exactly one from. */
function GroupChoiceRow({
  title,
  detail,
  isDetailWhole = false,
  children,
  isPicked,
  isDisabled = false,
  isUnavailable = false,
  onPick,
  testID,
}: GroupChoiceRowProps) {
  const styles = useThemeStyles();
  const isOff = isDisabled || isUnavailable;
  return (
    <PressableWithFeedback
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityRole={CONST.ROLE.RADIO}
      accessibilityState={{checked: isPicked, disabled: isOff}}
      // The web doesn't read the state.
      aria-checked={isPicked}
      disabled={isOff}
      onPress={onPick}
      hoverStyle={styles.hoveredComponentBG}
      style={[
        styles.groupSettingsRow,
        isUnavailable && styles.opacitySemiTransparent,
      ]}
      testID={testID}>
      {children}
      <View style={styles.flex1}>
        <Text style={styles.headerText} numberOfLines={2}>
          {title}
        </Text>
        {!!detail && (
          <Text
            style={styles.mutedTextLabel}
            numberOfLines={isDetailWhole ? undefined : 1}>
            {detail}
          </Text>
        )}
      </View>
      <SelectCircle isChecked={isPicked} />
    </PressableWithFeedback>
  );
}

GroupChoiceRow.displayName = 'GroupChoiceRow';

export default GroupChoiceRow;
