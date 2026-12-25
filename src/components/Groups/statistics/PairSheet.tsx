import React, {forwardRef, useImperativeHandle, useState} from 'react';
import type {ForwardedRef, ReactNode} from 'react';
import ScrollView from '@components/ScrollView';
import useStyledSafeAreaInsets from '@hooks/useStyledSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import StatisticsSheet from '@screens/Statistics/period/sheets/StatisticsSheet';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type PairSheetRef = {
  /** Show the user and this person side by side */
  open: (otherID: UserID) => void;
};

type PairSheetProps = {
  /** The period, as over the list: "December 2026" */
  periodName: string;

  /** What it's compared with: "vs November" */
  comparison: string | undefined;

  /** What to show of somebody, or nothing when they can't be shown any more */
  renderPair: (otherID: UserID) => ReactNode;
};

/**
 * The two side by side, over the list they were opened from. It's laid out as
 * the screen is where there are only two: the period, who they are, the cards.
 *
 * It keeps to itself whether it's open and for whom. The list under it, which
 * can be forty people long, is drawn again otherwise with every tap.
 */
function PairSheet(
  {periodName, comparison, renderPair}: PairSheetProps,
  ref: ForwardedRef<PairSheetRef>,
) {
  const styles = useThemeStyles();
  const {paddingBottom} = useStyledSafeAreaInsets();
  // The sheet keeps its content while it slides away.
  const [otherID, setOtherID] = useState<UserID>();
  const [isOpen, setIsOpen] = useState(false);

  useImperativeHandle(
    ref,
    () => ({
      open: nextID => {
        setOtherID(nextID);
        setIsOpen(true);
      },
    }),
    [],
  );

  const pair = otherID ? renderPair(otherID) : null;
  // It closes for good with whoever is gone, so that it doesn't open by itself
  // should they come back.
  if (isOpen && !pair) {
    setIsOpen(false);
  }
  if (!otherID) {
    return null;
  }

  return (
    <StatisticsSheet
      isVisible={isOpen}
      title={periodName}
      subtitle={comparison}
      onClose={() => setIsOpen(false)}
      testID="group-statistics-sheet">
      <ScrollView
        contentContainerStyle={[
          styles.pt2,
          styles.statsSheetList(paddingBottom),
        ]}>
        {pair}
      </ScrollView>
    </StatisticsSheet>
  );
}

PairSheet.displayName = 'PairSheet';

export default forwardRef(PairSheet);
export type {PairSheetRef};
