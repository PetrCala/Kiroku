import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getGroupEmoji, getGroupIconKeys} from '@libs/GroupUtils';
import CONST from '@src/CONST';
import type {GroupIconKey} from '@src/types/onyx/Group';

type GroupIconPickerProps = {
  /** The picked picture. One this app doesn't know leaves all of them unpicked */
  value: string;

  onChange: (icon: GroupIconKey) => void;

  /** What there is to pick, for screen readers */
  label: string;
};

/**
 * The pictures a group can have (docs/groups.md, 9.1), all of them in sight, six
 * in a row on every phone.
 */
function GroupIconPicker({value, onChange, label}: GroupIconPickerProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View
      role={CONST.ROLE.RADIOGROUP}
      aria-label={label}
      style={styles.groupIcons}
      testID="group-icons">
      {getGroupIconKeys().map(icon => {
        const isPicked = icon === value;
        return (
          <PressableWithFeedback
            key={icon}
            accessibilityLabel={translate(`groups.icons.${icon}`)}
            role={CONST.ROLE.RADIO}
            accessibilityState={{checked: isPicked}}
            aria-checked={isPicked}
            onPress={() => onChange(icon)}
            wrapperStyle={styles.groupIconCell}
            style={[styles.groupIcon, isPicked && styles.groupOptionPicked]}
            testID={`group-icon-${icon}`}>
            <Text style={styles.groupIconEmoji}>{getGroupEmoji(icon)}</Text>
          </PressableWithFeedback>
        );
      })}
    </View>
  );
}

GroupIconPicker.displayName = 'GroupIconPicker';

export default GroupIconPicker;
