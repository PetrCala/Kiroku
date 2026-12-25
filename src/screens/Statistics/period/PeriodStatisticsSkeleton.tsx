import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {PeriodKind} from '@libs/Statistics/ledger';
import HeldCards from './HeldCards';
import KindTabs from './KindTabs';

type PeriodStatisticsSkeletonProps = {
  kind: PeriodKind;
  onSelectKind: (kind: PeriodKind) => void;
};

/**
 * The screen before there is a period to show: while its code is loading, and
 * after that while its data is. The tabs are the real ones and can be pressed.
 */
function PeriodStatisticsSkeleton({
  kind,
  onSelectKind,
}: PeriodStatisticsSkeletonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isAll = kind === 'all';
  // The others nearly always have a second comparison to switch to.
  const hasSwitch = !isAll && kind !== 'year';

  return (
    <View testID="statistics-skeleton">
      <KindTabs selected={kind} onSelect={onSelectKind} />
      <View
        style={[
          styles.statsPeriodBar,
          hasSwitch && styles.statsPeriodBarHeldWithSwitch,
        ]}>
        <View style={styles.gap2}>
          <Skeleton width={140} height={14} />
          {!isAll && <Skeleton width={84} height={11} />}
        </View>
      </View>
      <HeldCards label={translate('common.loading')} />
    </View>
  );
}

PeriodStatisticsSkeleton.displayName = 'PeriodStatisticsSkeleton';

export default PeriodStatisticsSkeleton;
