import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useThemeStyles from '@hooks/useThemeStyles';

type HeldCardsProps = {
  /** What a screen reader says in their place: what is being waited for. */
  label: string;
};

/**
 * The places of the first cards while the sessions they count are on their
 * way. A total that is still growing is never shown.
 */
function HeldCards({label}: HeldCardsProps) {
  const styles = useThemeStyles();

  return (
    <View accessible accessibilityLabel={label} testID="statistics-held-cards">
      <View style={styles.statsCard}>
        <Skeleton width={52} height={14} />
        <Skeleton width={120} height={40} style={styles.mt2} />
        <Skeleton width={220} height={14} style={styles.mt2} />
        <Skeleton height={190} style={styles.mt4} />
      </View>
      <View style={styles.statsCard}>
        <Skeleton width={110} height={14} />
        <Skeleton height={92} style={styles.mt2} />
      </View>
      <View style={styles.statsCard}>
        <Skeleton width={90} height={14} />
        <Skeleton height={150} style={styles.mt2} />
      </View>
    </View>
  );
}

HeldCards.displayName = 'HeldCards';

export default HeldCards;
