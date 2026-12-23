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

  /** In front of the texts, such as a photo */
  children?: ReactNode;

  isPicked: boolean;
  isDisabled?: boolean;
  onPick: () => void;
  testID: string;
};

/** One of several things to pick exactly one from. */
function GroupChoiceRow({
  title,
  detail,
  children,
  isPicked,
  isDisabled = false,
  onPick,
  testID,
}: GroupChoiceRowProps) {
  const styles = useThemeStyles();
  return (
    <PressableWithFeedback
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityRole={CONST.ROLE.RADIO}
      accessibilityState={{checked: isPicked, disabled: isDisabled}}
      disabled={isDisabled}
      onPress={onPick}
      hoverStyle={styles.hoveredComponentBG}
      style={styles.groupSettingsRow}
      testID={testID}>
      {children}
      <View style={styles.flex1}>
        <Text style={styles.groupRowTitle} numberOfLines={2}>
          {title}
        </Text>
        {!!detail && (
          <Text style={styles.groupRowDetail} numberOfLines={1}>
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
