import {View} from 'react-native';
import {ChartCard} from '@components/Charts/ChartCard';
import {ChartSkeleton} from '@components/Charts/ChartSkeleton';
import ScrollView from '@components/ScrollView';
import Skeleton from '@components/Skeleton';
import {StatsFilterToolbarSkeleton} from '@components/Statistics/StatsFilterToolbar';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {TranslationPaths} from '@src/languages/types';

const TAB_LABEL_KEYS: readonly TranslationPaths[] = [
  'statistics.tabs.overview.label',
  'statistics.tabs.trends.label',
  'statistics.tabs.patterns.label',
  'statistics.tabs.breakdown.label',
];

// Tile counts for Overview's three KPI groups: wins / load / risk. Matching
// the real card counts lets the skeleton tiles wrap exactly like KpiCardGroup.
const KPI_GROUP_COUNTS = [2, 3, 3] as const;

/**
 * Layout-faithful placeholder mirroring the Overview tab — the default
 * landing tab whenever StatisticsScreen mounts. Rendered while
 * `StatisticsTabs` is being dynamically imported in
 * `StatisticsScreen.tsx`. The match-the-destination strategy keeps the
 * visual transition between this skeleton and the real Overview minimal:
 * tab bar gains interactivity + an animated indicator, every body
 * placeholder stays in the same shape because Overview itself starts in
 * its `isLoading` state.
 *
 * Importantly this file does NOT import `react-native-tab-view` or any
 * chart components — only the cheap `ChartSkeleton` primitives and
 * `ChartCard` shell. That keeps the first-frame paint free of
 * Reanimated worklet init and Skia/Victory parsing.
 */
function StatisticsScreenSkeleton() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <View style={styles.flex1}>
      <View style={styles.statisticsSkeletonTabBar}>
        {TAB_LABEL_KEYS.map((labelKey, idx) => (
          <View
            key={labelKey}
            style={[styles.flex1, styles.alignItemsCenter, styles.pv3]}>
            <Text
              style={[
                styles.topTabBarLabel,
                {color: idx === 0 ? theme.text : theme.textSupporting},
              ]}>
              {translate(labelKey)}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.statisticsSkeletonTabIndicator} />

      <StatsFilterToolbarSkeleton showDrinkTypeFilter={false} />

      <ScrollView contentContainerStyle={styles.p4}>
        {/* Hero KPI (total units). */}
        <View style={styles.mb3}>
          <ChartSkeleton variant="kpi" />
        </View>

        {/* KPI groups: wins (2) / load (3) / risk (3), each with a label. */}
        {KPI_GROUP_COUNTS.map((groupCount, idx) => (
          <View
            // eslint-disable-next-line react/no-array-index-key
            key={`kpi-group-${idx}`}
            style={styles.mb3}>
            <Skeleton width="30%" height={10} radius={2} style={styles.mb1} />
            <ChartSkeleton variant="kpiRow" count={groupCount} />
          </View>
        ))}

        {/* Period breakdown (bar list). */}
        <ChartCard
          title={translate('statistics.tabs.overview.texture.series.title')}>
          <ChartSkeleton variant="barList" />
        </ChartCard>

        {/* Intensity distribution. */}
        <ChartCard
          title={translate(
            'statistics.tabs.overview.texture.distribution.title',
          )}>
          <ChartSkeleton variant="distribution" />
        </ChartCard>
      </ScrollView>
    </View>
  );
}

StatisticsScreenSkeleton.displayName = 'StatisticsScreenSkeleton';

export default StatisticsScreenSkeleton;
