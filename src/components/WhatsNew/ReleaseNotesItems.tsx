import React from 'react';
import type {LayoutChangeEvent} from 'react-native';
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

/** How many lines have to be in view under a picture (docs/whats-new.md, 8.2). */
const FIRST_LINES = 3;

type ReleaseNotesItemsProps = {
  notes: ReleaseNotes;

  /** Told the room the first three lines take, or as many as there are */
  onFirstLinesLayout?: (event: LayoutChangeEvent) => void;
};

/**
 * What changed in a release, line by line (docs/whats-new.md, 8.1), on its
 * screen and on the page with every version. Lines whose feature is off are left
 * out. The room around the list is up to whoever shows it.
 */
function ReleaseNotesItems({
  notes,
  onFirstLinesLayout,
}: ReleaseNotesItemsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {preferredLocale} = useLocalize();
  const isFlagOn = useFeatureFlagResolver();

  const lines = getVisibleItems(notes, isFlagOn).map(({icon, text}) => (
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
  ));

  return (
    <View style={styles.releaseNotesItems}>
      <View
        style={styles.releaseNotesItems}
        onLayout={onFirstLinesLayout}
        testID="release-notes-first-lines">
        {lines.slice(0, FIRST_LINES)}
      </View>
      {lines.slice(FIRST_LINES)}
    </View>
  );
}

ReleaseNotesItems.displayName = 'ReleaseNotesItems';

export default ReleaseNotesItems;
