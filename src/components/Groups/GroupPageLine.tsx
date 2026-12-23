import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type IconAsset from '@src/types/utils/IconAsset';

type GroupPageLineProps = {
  text: string;

  /** Before the text. A line with one is an aside, a line without it an action */
  icon?: IconAsset;

  onPress: () => void;
  testID: string;
};

/**
 * One line across a group's page that leads somewhere, as quiet as "Have a
 * session code?" under the friend list.
 */
function GroupPageLine({text, icon, onPress, testID}: GroupPageLineProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  return (
    <PressableWithFeedback
      accessibilityLabel={text}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={styles.groupPageLine}
      testID={testID}>
      {!!icon && (
        <Icon
          src={icon}
          width={variables.iconSizeMedium}
          height={variables.iconSizeMedium}
          fill={theme.icon}
        />
      )}
      <Text
        style={[
          styles.textLabel,
          styles.flex1,
          icon ? styles.groupQuietText : styles.textStrong,
        ]}>
        {text}
      </Text>
      <Icon
        src={KirokuIcons.ArrowRight}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.icon}
      />
    </PressableWithFeedback>
  );
}

GroupPageLine.displayName = 'GroupPageLine';

export default GroupPageLine;
