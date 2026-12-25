import React from 'react';
import type {ReactNode} from 'react';
import ScrollView from '@components/ScrollView';
import useStyledSafeAreaInsets from '@hooks/useStyledSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import StatisticsSheet from '@screens/Statistics/period/sheets/StatisticsSheet';

type PairSheetProps = {
  isVisible: boolean;

  /** The period, as over the list: "December 2026" */
  periodName: string;

  /** What it's compared with: "vs November" */
  comparison: string | undefined;
  onClose: () => void;
  children: ReactNode;
};

/**
 * The two side by side, over the list they were opened from. It's laid out as
 * the screen is where there are only two: the period, who they are, the cards.
 */
function PairSheet({
  isVisible,
  periodName,
  comparison,
  onClose,
  children,
}: PairSheetProps) {
  const styles = useThemeStyles();
  const {paddingBottom} = useStyledSafeAreaInsets();

  return (
    <StatisticsSheet
      isVisible={isVisible}
      title={periodName}
      subtitle={comparison}
      onClose={onClose}
      testID="group-statistics-sheet">
      <ScrollView
        contentContainerStyle={[
          styles.pt2,
          styles.statsSheetList(paddingBottom),
        ]}>
        {children}
      </ScrollView>
    </StatisticsSheet>
  );
}

PairSheet.displayName = 'PairSheet';

export default PairSheet;
