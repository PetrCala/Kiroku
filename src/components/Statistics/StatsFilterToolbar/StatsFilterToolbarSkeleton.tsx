import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useThemeStyles from '@hooks/useThemeStyles';

type StatsFilterToolbarSkeletonProps = {
  /**
   * Mirror of `StatsFilterToolbar`'s prop — when false the drink-type chip
   * row is omitted (the Overview tab opts out).
   */
  showDrinkTypeFilter?: boolean;
};

const CHIP_COUNT = 4;

/**
 * Static, layout-faithful placeholder for `StatsFilterToolbar`. Used by the
 * Statistics loading skeletons (full-screen skeleton + per-tab lazy
 * placeholder). Imports nothing heavy — only `View` + the shared `Skeleton`
 * primitive — so it stays out of the deferred chart bundle.
 */
function StatsFilterToolbarSkeleton({
  showDrinkTypeFilter = true,
}: StatsFilterToolbarSkeletonProps) {
  const styles = useThemeStyles();

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={styles.statsFilterToolbar}>
      <View style={styles.statsFilterToolbarSkeletonRow}>
        <View style={styles.statsFilterToolbarSkeletonRange}>
          <Skeleton width="100%" height={32} radius={8} />
        </View>
        <Skeleton width={88} height={32} radius={8} />
      </View>
      <View
        // Mirrors the shared PeriodHeader row: label leading, two round 32pt nav
        // buttons trailing, 48pt tall.
        style={styles.periodHeader}>
        <Skeleton width={140} height={18} radius={6} />
        <View style={styles.flex1} />
        <View style={styles.periodHeaderNavButtonGap}>
          <Skeleton width={32} height={32} radius={16} />
        </View>
        <View style={styles.periodHeaderNavButtonGap}>
          <Skeleton width={32} height={32} radius={16} />
        </View>
      </View>
      {showDrinkTypeFilter ? (
        <View style={styles.statsFilterToolbarSkeletonChips}>
          {Array.from({length: CHIP_COUNT}, (_v, i) => (
            <Skeleton
              // eslint-disable-next-line react/no-array-index-key
              key={`chip-${i}`}
              width={56}
              height={28}
              radius={14}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

StatsFilterToolbarSkeleton.displayName = 'StatsFilterToolbarSkeleton';

export default StatsFilterToolbarSkeleton;
