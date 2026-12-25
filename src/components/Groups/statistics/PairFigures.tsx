import React from 'react';
import GroupQuietLink from '@components/Groups/GroupQuietLink';
import useLocalize from '@hooks/useLocalize';
import type {StatisticsCard} from '@libs/GroupStatistics';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import PairCards from './PairCards';
import StatisticsNote from './StatisticsNote';
import type {CardText} from './words';

type PairFiguresProps = {
  otherID: UserID;

  /** The cards of the two (`getPairCards`) */
  cards: readonly StatisticsCard[];
  describeCard: (card: StatisticsCard) => CardText;

  /** Whether the other one compares only days, and that's why there's one card */
  isOtherDaysOnly: boolean;
  onOpenMonth: () => void;

  /** Go to another screen, from the sheet as well */
  onOpen: (route: Route) => void;
};

/** The two side by side, with whatever else there is to say about them. */
function PairFigures({
  otherID,
  cards,
  describeCard,
  isOtherDaysOnly,
  onOpenMonth,
  onOpen,
}: PairFiguresProps) {
  const {translate} = useLocalize();

  return (
    <>
      <PairCards
        cards={cards.map(describeCard)}
        isOtherDaysOnly={isOtherDaysOnly}
        onOpenMonth={onOpenMonth}
      />
      <StatisticsNote hasUnits={cards.some(({figure}) => figure === 'units')} />
      <GroupQuietLink
        text={translate('groups.statistics.pair.openProfile')}
        onPress={() => onOpen(ROUTES.PROFILE.getRoute(otherID))}
        testID="group-statistics-open-profile"
      />
    </>
  );
}

PairFigures.displayName = 'PairFigures';

export default PairFigures;
