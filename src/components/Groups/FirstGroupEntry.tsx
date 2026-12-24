import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useGroupList from '@hooks/useGroupList';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

/**
 * The way to a first group: a quiet line that ends the friend list, in the style
 * of "Have a session code?" above it (docs/groups.md, 4.1). It's the last one,
 * so that nothing moves when it comes. An invite doesn't take it away: nobody has
 * to answer one to get a group of their own. Renders nothing for somebody with a
 * group, and until that's known.
 */
function FirstGroupEntry() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const theme = useTheme();
  const isCodeLineShown = useSharedSessionsEnabled();
  const {groups, isLoaded} = useGroupList();
  if (!isLoaded || groups.length > 0) {
    return null;
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={`${translate('groups.strip.question')} ${translate('groups.strip.start')}`}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.GROUP_CREATE)}
      style={[
        styles.friendListEndLine,
        styles.borderTop,
        // The line above has this gap over it, and is one block with this one.
        !isCodeLineShown && styles.mt2,
      ]}
      testID="groups-start-first">
      <Icon
        src={KirokuIcons.Plus}
        width={variables.iconSizeMedium}
        height={variables.iconSizeMedium}
        fill={theme.icon}
      />
      <Text
        style={[
          styles.textLabelSupporting,
          styles.flex1,
          styles.textIconColor,
        ]}>
        {`${translate('groups.strip.question')} `}
        <Text style={[styles.textLabel, styles.textStrong]}>
          {translate('groups.strip.start')}
        </Text>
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

FirstGroupEntry.displayName = 'FirstGroupEntry';

export default FirstGroupEntry;
