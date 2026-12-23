import type {ReactElement} from 'react';
import {View} from 'react-native';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import type {KpiCardProps} from './KpiCard';
import KpiCard from './KpiCard';

type KpiCardGroupProps = {
  cards: KpiCardProps[];
  /** When true, every card in the group renders its skeleton state. */
  isLoading?: boolean;
};

/**
 * Renders a responsive grid of KpiCards. 3-up on wider phones / tablets,
 * 2-up on narrow phones. Items wrap onto subsequent rows.
 *
 * Layout uses flexbox row + percentage widths so it gracefully degrades
 * when the card count isn't divisible by the column count.
 */
function KpiCardGroup({cards, isLoading}: KpiCardGroupProps): ReactElement {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {shouldUseNarrowLayout} = useResponsiveLayout();
  const columns = shouldUseNarrowLayout ? 2 : 3;
  const widthPercent = `${100 / columns}%` as const;

  return (
    <View style={[styles.flexRow, styles.flexWrap, styles.mhn1]}>
      {cards.map((card, idx) => (
        <View
          // eslint-disable-next-line react/no-array-index-key
          key={`kpi-${idx}`}
          style={[
            styles.ph1,
            styles.pv1,
            StyleUtils.getWidthStyle(widthPercent),
          ]}>
          <KpiCard
            label={card.label}
            value={card.value}
            unit={card.unit}
            delta={card.delta}
            sparkline={card.sparkline}
            tone={card.tone}
            polarity={card.polarity}
            onPress={card.onPress}
            accessibilityLabel={card.accessibilityLabel}
            surface={card.surface}
            isLoading={isLoading}
          />
        </View>
      ))}
    </View>
  );
}

export default KpiCardGroup;
export type {KpiCardGroupProps};
