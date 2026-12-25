import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import StatCard from '@components/Statistics/period/StatCard';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import type {GroupStatisticsFigure} from '@src/types/onyx';

/** As much as there is to show of the two before their cards come. */
const PAIR_CARDS = 3;

/** As high as a figure's two bars with the gap between them. */
const BARS_HEIGHT = 11;

/**
 * The shapes of what's coming. The one text around them says that it's loading;
 * on the web each shape would say so as well.
 */
function Shapes({children}: {children: ReactNode}) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants">
      {children}
    </View>
  );
}

type RowSkeletonProps = {
  hasPhoto?: boolean;
  hasBars?: boolean;
};

/** Somebody's row, exactly as tall as the real one. */
function RowSkeleton({hasPhoto = false, hasBars = true}: RowSkeletonProps) {
  const styles = useThemeStyles();

  return (
    <View style={hasPhoto ? styles.groupFigureRow : styles.groupPairRow}>
      {!!hasPhoto && (
        <Skeleton height={variables.groupFigurePhotoSize} circle />
      )}
      <View style={hasPhoto ? styles.flex1 : undefined}>
        <View
          style={
            hasPhoto
              ? styles.groupFigureTextsHeld
              : [styles.groupFigureTextsHeld, styles.groupPairTextsHeld]
          }>
          <Skeleton width={88} height={variables.fontSizeLabel} />
          <Skeleton width={56} height={variables.fontSizeLabel} />
        </View>
        {!!hasBars && (
          <Skeleton height={BARS_HEIGHT} style={styles.groupFigureBars} />
        )}
      </View>
      {!!hasPhoto && <View style={styles.groupFigureRowEnd} />}
    </View>
  );
}

type StatisticsSkeletonProps = {
  /**
   * The figure on the card, whose name is there from the start. Without it, not
   * even that is known yet.
   */
  figure?: GroupStatisticsFigure;

  /** How many people are likely to come */
  rowCount: number;
};

/** The places of the rows while their days are on the way. */
function StatisticsSkeleton({figure, rowCount}: StatisticsSkeletonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  // What everyone drinks has neither bars nor a change to put in words.
  const hasBars = figure !== 'drinks';

  return (
    <StatCard
      title={
        figure ? translate(`groups.statistics.cards.${figure}`) : undefined
      }
      testID="group-statistics-loading">
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={translate('groups.statistics.loading')}>
        <Shapes>
          {!figure && (
            <View style={[styles.groupFigureTextsHeld, styles.mb1]}>
              <Skeleton width={132} height={variables.fontSizeNormal} />
            </View>
          )}
          {!!hasBars && (
            <>
              <View style={styles.groupFigureTextsHeld}>
                <Skeleton width={216} height={variables.fontSizeLabel} />
              </View>
              <View style={styles.groupFigureLegendHeld}>
                <Skeleton width={176} height={variables.fontSizeSmall} />
              </View>
            </>
          )}
          <View style={styles.groupFigureRows}>
            {Array.from({length: rowCount}, (_, index) => (
              <RowSkeleton key={index} hasPhoto hasBars={hasBars} />
            ))}
          </View>
        </Shapes>
      </View>
    </StatCard>
  );
}

/** The same for the two side by side. */
function PairSkeleton() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={translate('groups.statistics.loading')}
      testID="group-statistics-loading">
      <Shapes>
        <View style={[styles.groupPairHeader, styles.justifyContentBetween]}>
          <Skeleton height={variables.groupPairPhotoSize} circle />
          <Skeleton height={variables.groupPairPhotoSize} circle />
        </View>
        <View style={[styles.groupPairLegend, styles.groupFigureLegendHeld]}>
          <Skeleton width={176} height={variables.fontSizeSmall} />
        </View>
        {Array.from({length: PAIR_CARDS}, (_, index) => (
          <View key={index} style={styles.statsCard}>
            <View style={[styles.groupFigureTextsHeld, styles.mb1]}>
              <Skeleton width={132} height={variables.fontSizeNormal} />
            </View>
            <RowSkeleton />
            <RowSkeleton />
          </View>
        ))}
      </Shapes>
    </View>
  );
}

/** The whole screen before the group is there: nothing on it can be pressed. */
function StatisticsScreenSkeleton({rowCount}: {rowCount: number}) {
  const styles = useThemeStyles();

  return (
    <View>
      <Shapes>
        <Skeleton
          height={variables.touchTargetSize}
          radius={12}
          style={styles.mh3}
        />
        <View
          style={[styles.statsPeriodBar, styles.statsPeriodBarHeldWithSwitch]}>
          <View style={styles.gap2}>
            <Skeleton width={140} height={14} />
            <Skeleton width={84} height={11} />
          </View>
        </View>
      </Shapes>
      <StatisticsSkeleton rowCount={rowCount} />
    </View>
  );
}

Shapes.displayName = 'Shapes';
RowSkeleton.displayName = 'RowSkeleton';
StatisticsSkeleton.displayName = 'StatisticsSkeleton';
PairSkeleton.displayName = 'PairSkeleton';
StatisticsScreenSkeleton.displayName = 'StatisticsScreenSkeleton';

export default StatisticsSkeleton;
export {PairSkeleton, StatisticsScreenSkeleton};
