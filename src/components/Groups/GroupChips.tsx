import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {GroupChip} from './getGroupChips';
import GroupTile from './GroupTile';

type GroupChipsProps = {
  chips: GroupChip[];

  /** Called with everybody who is picked after a tap */
  onPick: (selected: UserID[]) => void;
};

/**
 * The user's groups in one row over a list of friends to pick from, to pick
 * everybody from one of them at once.
 */
function GroupChips({chips, onPick}: GroupChipsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  if (chips.length === 0) {
    return null;
  }
  return (
    <ScrollView
      horizontal
      accessibilityLabel={translate('groups.start.chipsA11y')}
      keyboardShouldPersistTaps="always"
      showsHorizontalScrollIndicator={false}
      style={[styles.flexGrow0, styles.flexShrink0]}
      contentContainerStyle={[
        styles.alignItemsCenter,
        styles.gap2,
        styles.ph4,
        styles.pv2,
      ]}
      testID="group-chips">
      {chips.map(
        ({groupID, name, icon, isPicked, isDisabled, nextSelected}) => (
          <PressableWithFeedback
            key={groupID}
            accessibilityLabel={translate('groups.start.chipA11y', {
              groupName: name,
            })}
            accessibilityRole={CONST.ROLE.CHECKBOX}
            accessibilityState={{checked: isPicked, disabled: isDisabled}}
            disabled={isDisabled}
            disabledStyle={styles.opacitySemiTransparent}
            onPress={() => onPick(nextSelected)}
            style={[styles.groupChip, isPicked && styles.groupOptionPicked]}
            testID={`group-chip-${groupID}`}>
            <GroupTile icon={icon} name={name} size={28} />
            <Text
              style={[styles.textLabel, styles.textStrong, styles.flexShrink1]}
              numberOfLines={1}>
              {name}
            </Text>
            {isPicked ? (
              <Icon src={KirokuIcons.Checkmark} small fill={theme.text} />
            ) : null}
          </PressableWithFeedback>
        ),
      )}
    </ScrollView>
  );
}

GroupChips.displayName = 'GroupChips';

export default GroupChips;
