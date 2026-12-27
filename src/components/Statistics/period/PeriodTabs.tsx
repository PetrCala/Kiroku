import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type PeriodTab<TKind extends string> = {kind: TKind; text: string};

type PeriodTabsProps<TKind extends string> = {
  tabs: ReadonlyArray<PeriodTab<TKind>>;
  selected: TKind;
  onSelect: (kind: TKind) => void;
  accessibilityLabel: string;
};

/** How long a stretch the screen is about, as one segmented control. */
function PeriodTabs<TKind extends string>({
  tabs,
  selected,
  onSelect,
  accessibilityLabel,
}: PeriodTabsProps<TKind>) {
  const styles = useThemeStyles();

  return (
    <View
      style={styles.statsPeriodTabs}
      role={CONST.ROLE.TABLIST}
      aria-label={accessibilityLabel}
      testID="statistics-period-tabs">
      {tabs.map(({kind, text}) => {
        const isSelected = kind === selected;
        return (
          <PressableWithFeedback
            key={kind}
            accessibilityLabel={text}
            role={CONST.ROLE.TAB}
            aria-selected={isSelected}
            onPress={() => onSelect(kind)}
            // Wider for a longer word, so none of them is cut.
            wrapperStyle={styles.flexGrow1}
            style={styles.statsPeriodTab}
            testID={`statistics-period-tab-${kind}`}>
            <View
              style={[
                styles.statsPeriodTabPill,
                isSelected && styles.statsPeriodSelected,
              ]}>
              <Text
                numberOfLines={1}
                style={[
                  styles.statsPeriodTabText,
                  isSelected && styles.textPlainColor,
                ]}>
                {text}
              </Text>
            </View>
          </PressableWithFeedback>
        );
      })}
    </View>
  );
}

PeriodTabs.displayName = 'PeriodTabs';

export default PeriodTabs;
export type {PeriodTab, PeriodTabsProps};
