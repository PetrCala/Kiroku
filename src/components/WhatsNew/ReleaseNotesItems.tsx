import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import Text from '@components/Text';
import useFeatureFlagResolver from '@hooks/useFeatureFlagResolver';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getLocalizedText, getVisibleItems} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import WHATS_NEW_ICONS from '@libs/WhatsNew/icons';

type ReleaseNotesItemsProps = {
  notes: ReleaseNotes;
};

/**
 * What changed in a release, line by line (docs/whats-new.md, 8.1), on its
 * screen and on the page with every version. Lines whose feature is off are left
 * out. The room around the list is up to whoever shows it.
 */
function ReleaseNotesItems({notes}: ReleaseNotesItemsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {preferredLocale} = useLocalize();
  const isFlagOn = useFeatureFlagResolver();

  return (
    <View style={styles.releaseNotesItems}>
      {getVisibleItems(notes, isFlagOn).map(({icon, text}) => (
        <View key={text.en} style={[styles.flexRow, styles.gap4]}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden>
            <Icon src={WHATS_NEW_ICONS[icon]} fill={theme.appColor} />
          </View>
          <Text style={[styles.flex1, styles.textSupporting]}>
            {getLocalizedText(text, preferredLocale)}
          </Text>
        </View>
      ))}
    </View>
  );
}

ReleaseNotesItems.displayName = 'ReleaseNotesItems';

export default ReleaseNotesItems;
