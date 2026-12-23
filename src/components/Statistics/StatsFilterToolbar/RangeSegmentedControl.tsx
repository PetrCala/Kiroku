import React, {useCallback} from 'react';
import {View} from 'react-native';
import PressableWithFeedback from '@components/Pressable/PressableWithFeedback';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {RangePreset} from '@components/StatsContextProvider/types';
import variables from '@styles/variables';
import type {TranslationPaths} from '@src/languages/types';

const PRESETS: ReadonlyArray<{
  value: RangePreset;
  labelKey: TranslationPaths;
}> = [
  {value: 'W', labelKey: 'statistics.filters.range.W'},
  {value: 'M', labelKey: 'statistics.filters.range.M'},
  {value: '6M', labelKey: 'statistics.filters.range.sixM'},
  {value: 'Y', labelKey: 'statistics.filters.range.Y'},
  {value: 'All', labelKey: 'statistics.filters.range.all'},
  {value: 'Custom', labelKey: 'statistics.filters.range.custom'},
];

type Props = {
  value: RangePreset;
  onChange: (next: RangePreset) => void;
};

function RangeSegmentedControl({value, onChange}: Props) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {appColor, border, text, textReversed} = useTheme();

  const renderPill = useCallback(
    (preset: RangePreset, labelKey: TranslationPaths) => {
      const isSelected = preset === value;
      return (
        <PressableWithFeedback
          key={preset}
          accessibilityLabel={translate(labelKey)}
          accessibilityRole="button"
          accessibilityState={{selected: isSelected}}
          onPress={() => onChange(preset)}
          style={[
            styles.filterPill,
            styles.rangeSegmentedControlPill,
            {
              backgroundColor: isSelected ? appColor : 'transparent',
              borderColor: isSelected ? appColor : border,
            },
          ]}>
          <Text
            color={isSelected ? textReversed : text}
            fontSize={variables.filterPillFontSize}>
            {translate(labelKey)}
          </Text>
        </PressableWithFeedback>
      );
    },
    [
      value,
      onChange,
      appColor,
      border,
      styles.filterPill,
      styles.rangeSegmentedControlPill,
      text,
      textReversed,
      translate,
    ],
  );

  return (
    <View
      accessibilityLabel={translate(
        'statistics.filters.a11y.rangeSegmentedControl',
      )}
      accessibilityRole="tablist"
      style={styles.rangeSegmentedControl}>
      {PRESETS.map(({value: preset, labelKey}) => renderPill(preset, labelKey))}
    </View>
  );
}

RangeSegmentedControl.displayName = 'RangeSegmentedControl';

export default RangeSegmentedControl;
