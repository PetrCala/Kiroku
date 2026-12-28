import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';

/** The space under it, the home bar's own included. */
const BOTTOM_SPACE = 26;

type KeepPaletteBarProps = {
  /** The name of the palette that's tried on. */
  name: string;
  onKeep: () => void;
};

/** Offers to keep a palette that's only tried on, and to wear it with Plus. */
function KeepPaletteBar({name, onKeep}: KeepPaletteBarProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {bottom} = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.plusPaletteBar,
        // The screen keeps clear of the home bar by itself.
        StyleUtils.getPaddingBottom(Math.max(BOTTOM_SPACE - bottom, 0)),
      ]}
      testID="keep-palette">
      <View accessibilityLiveRegion="polite" style={styles.plusPaletteBarText}>
        <Text style={styles.textStrong}>
          {translate('plus.palettes.suitsYou', {name})}
        </Text>
        <Text style={styles.mutedTextLabel}>
          {translate('plus.palettes.wearIt')}
        </Text>
      </View>
      <Button
        success
        large
        text={translate('plus.palettes.keepIt')}
        onPress={onKeep}
        style={styles.flexGrow1}
        testID="keep-palette-button"
      />
    </View>
  );
}

KeepPaletteBar.displayName = 'KeepPaletteBar';

export default KeepPaletteBar;
