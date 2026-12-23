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

  /** Whether it opens something right here instead of leading elsewhere */
  opensInPlace?: boolean;

  onPress: () => void;
  testID: string;
};

/**
 * One line across a group's page that leads somewhere or opens something, as
 * quiet as "Have a session code?" under the friend list.
 */
function GroupPageLine({
  text,
  icon,
  opensInPlace = false,
  onPress,
  testID,
}: GroupPageLineProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  return (
    <PressableWithFeedback
      accessibilityLabel={text}
      accessibilityRole={CONST.ROLE.BUTTON}
      // It's gone once it's opened, so it's only ever there closed.
      accessibilityState={opensInPlace ? {expanded: false} : undefined}
      aria-expanded={opensInPlace ? false : undefined}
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
        src={opensInPlace ? KirokuIcons.ArrowDown : KirokuIcons.ArrowRight}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.icon}
      />
    </PressableWithFeedback>
  );
}

GroupPageLine.displayName = 'GroupPageLine';

export default GroupPageLine;
