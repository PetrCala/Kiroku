import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PeriodNavButton} from '@components/PeriodHeader';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type PeriodBarProps = {
  /** The period on screen: "December 2026" */
  name: string;

  /** Opens the list of all periods. Left out when there is only the one. */
  onOpenList?: () => void;
  listAccessibilityLabel: string;

  /** What it's compared with: "vs November". Left out when nothing is. */
  comparison?: string;

  /** Swaps the comparison for the other one. Left out when there's no other. */
  onSwitchComparison?: () => void;
  switchAccessibilityLabel?: string;

  onPrevious: () => void;
  onNext: () => void;
  canGoPrevious: boolean;
  canGoNext: boolean;

  /** Without them for the whole history, which has no neighbours. */
  hasArrows: boolean;
};

/**
 * Which period the screen is about and what it's compared with, between the
 * arrows that move it. It stays at the top while the cards scroll.
 */
function PeriodBar({
  name,
  onOpenList,
  listAccessibilityLabel,
  comparison,
  onSwitchComparison,
  switchAccessibilityLabel,
  onPrevious,
  onNext,
  canGoPrevious,
  canGoNext,
  hasArrows,
}: PeriodBarProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const canSwitch = !!comparison && !!onSwitchComparison;
  const nameStyle = [
    styles.statsPeriodName,
    canSwitch && styles.statsPeriodNameAboveSwitch,
  ];
  const rowStyle = [styles.flexRow, styles.alignItemsCenter];

  // Two lines are for half-years over the turn of a year, on narrow screens or
  // with large text: "Prosinec 2025 až květen 2026".
  const nameText = (
    <Text
      style={[styles.periodHeaderLabelText, styles.flexShrink1]}
      numberOfLines={2}
      testID="statistics-period-name">
      {name}
    </Text>
  );
  const comparisonText = !!comparison && (
    <Text
      style={[styles.statsNote, styles.flexShrink1]}
      numberOfLines={2}
      testID="statistics-comparison-name">
      {comparison}
    </Text>
  );

  return (
    <View style={styles.statsPeriodBar} testID="statistics-period-bar">
      <View
        style={[
          styles.statsPeriodBarFill,
          canSwitch && styles.statsPeriodBarFillWithSwitch,
        ]}
      />
      <View style={[styles.flex1, styles.alignItemsStart]}>
        {onOpenList ? (
          <PressableWithFeedback
            onPress={onOpenList}
            role={CONST.ROLE.BUTTON}
            accessibilityLabel={listAccessibilityLabel}
            style={nameStyle}
            testID="statistics-open-period-list">
            <View style={rowStyle}>
              {nameText}
              <Icon
                src={KirokuIcons.DownArrow}
                fill={theme.textSupporting}
                width={12}
                height={12}
                additionalStyles={styles.ml1}
              />
            </View>
            {!canSwitch && comparisonText}
          </PressableWithFeedback>
        ) : (
          <View style={nameStyle}>
            {nameText}
            {!canSwitch && comparisonText}
          </View>
        )}
        {canSwitch ? (
          <PressableWithFeedback
            onPress={onSwitchComparison}
            role={CONST.ROLE.BUTTON}
            accessibilityLabel={`${comparison}. ${switchAccessibilityLabel}`}
            style={styles.statsPeriodSwitch}
            testID="statistics-switch-comparison">
            <View style={rowStyle}>
              {comparisonText}
              <Icon
                src={KirokuIcons.ArrowUpDown}
                fill={theme.textSupporting}
                width={12}
                height={12}
                additionalStyles={styles.ml1}
              />
            </View>
          </PressableWithFeedback>
        ) : null}
      </View>
      {!!hasArrows && (
        <View style={styles.statsPeriodArrows}>
          <PeriodNavButton
            direction={CONST.DIRECTION.LEFT}
            onPress={onPrevious}
            disabled={!canGoPrevious}
            hasLargeTarget
          />
          <PeriodNavButton
            direction={CONST.DIRECTION.RIGHT}
            onPress={onNext}
            disabled={!canGoNext}
            hasLargeTarget
          />
        </View>
      )}
    </View>
  );
}

PeriodBar.displayName = 'PeriodBar';

export default PeriodBar;
export type {PeriodBarProps};
