import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {GroupStatisticsFigure} from '@src/types/onyx';

type FigureTabsProps = {
  figures: readonly GroupStatisticsFigure[];
  selected: GroupStatisticsFigure;
  onSelect: (figure: GroupStatisticsFigure) => void;

  /** Whether the comparison over them can be switched, which makes room itself */
  isUnderSwitch: boolean;
};

/**
 * Which figure of everybody is on the card. All of them are there to see, on two
 * lines if they have to be: one behind a swipe wouldn't be found.
 */
function FigureTabs({
  figures,
  selected,
  onSelect,
  isUnderSwitch,
}: FigureTabsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View
      style={[
        styles.groupFigureTabs,
        !isUnderSwitch && styles.groupFigureTabsUnderText,
      ]}
      role={CONST.ROLE.TABLIST}
      aria-label={translate('groups.statistics.figures.label')}
      testID="group-statistics-figures">
      {figures.map(figure => {
        const isSelected = figure === selected;
        const text = translate(`groups.statistics.figures.${figure}`);
        return (
          <PressableWithFeedback
            key={figure}
            accessibilityLabel={text}
            role={CONST.ROLE.TAB}
            aria-selected={isSelected}
            onPress={() => onSelect(figure)}
            style={styles.groupFigureTab}
            testID={`group-statistics-figure-${figure}`}>
            <View
              style={[
                styles.groupFigureTabPill,
                isSelected && styles.groupFigureTabPillActive,
              ]}>
              <Text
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

FigureTabs.displayName = 'FigureTabs';

export default FigureTabs;
