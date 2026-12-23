import {View} from 'react-native';
import {useChartTheme} from '@components/Charts/BaseChart';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';

type WeeklyTrendLegendProps = {
  /** Show the "Trend" item — hidden when there's no EWMA line (sparse data). */
  showTrend: boolean;
  /** Show the dashed "Previous period" item — Compare mode only. */
  showComparison: boolean;
};

/**
 * Color key for the weekly-units chart: a faint bar swatch ("this period"), a
 * solid deeper line ("trend"), and a dashed line ("previous period"). Pulls the
 * same tokens from `useChartTheme` as `TrendLine`, so the swatches always match
 * what's drawn.
 */
function WeeklyTrendLegend({
  showTrend,
  showComparison,
}: WeeklyTrendLegendProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {barFill, trendStroke, comparisonStroke} = useChartTheme();
  const dashStyle = [
    styles.weeklyTrendLegendDash,
    StyleUtils.getBackgroundColorStyle(comparisonStroke),
  ];

  return (
    <View
      style={[
        styles.flexRow,
        styles.flexWrap,
        styles.justifyContentCenter,
        styles.chartLegend,
      ]}>
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.chartLegendItem,
        ]}>
        <View
          style={[
            styles.weeklyTrendLegendBar,
            StyleUtils.getBackgroundColorStyle(barFill),
          ]}
        />
        <Text style={[styles.textMicroSupporting]}>
          {translate('statistics.tabs.trends.weeklyTrend.legend.perWeek')}
        </Text>
      </View>

      {showTrend ? (
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.chartLegendItem,
          ]}>
          <View
            style={[
              styles.weeklyTrendLegendLine,
              StyleUtils.getBackgroundColorStyle(trendStroke),
            ]}
          />
          <Text style={[styles.textMicroSupporting]}>
            {translate('statistics.tabs.trends.weeklyTrend.legend.trend')}
          </Text>
        </View>
      ) : null}

      {showComparison ? (
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.chartLegendItem,
          ]}>
          <View
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              styles.weeklyTrendLegendDashes,
            ]}>
            <View style={dashStyle} />
            <View style={dashStyle} />
            <View style={dashStyle} />
          </View>
          <Text style={[styles.textMicroSupporting]}>
            {translate('statistics.tabs.trends.comparison.legend')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

WeeklyTrendLegend.displayName = 'WeeklyTrendLegend';

export default WeeklyTrendLegend;
export type {WeeklyTrendLegendProps};
