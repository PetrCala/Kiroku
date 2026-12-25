import React, {useId} from 'react';
import {View} from 'react-native';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import FigureLegend from './FigureLegend';
import PersonRow, {OPENS_TEXT_PATHS} from './PersonRow';
import type {CardText, RowText} from './words';

type FigureCardProps = {
  card: CardText;
  onOpenRow: (row: RowText) => void;
};

/**
 * One figure of everybody (docs/group-statistics.md, 4.2). The rows come in the
 * order they stand in, the user's own first and then by name, and it isn't the
 * card's to change: a list sorted by who had the most would be a ranking.
 */
function FigureCard({card, onOpenRow}: FigureCardProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {figure, change, legend, rows} = card;
  const id = useId();
  const hintIDs = {pair: `${id}pair`, month: `${id}month`};

  return (
    <StatCard
      title={translate(`groups.statistics.cards.${figure}`)}
      testID="group-statistics-card">
      {!!change && (
        <Text style={styles.statsText} testID="group-statistics-change">
          {change}
        </Text>
      )}
      {!!legend && <FigureLegend legend={legend} />}
      <View style={styles.groupFigureRows}>
        {rows.map(row => (
          <PersonRow
            key={row.userID}
            row={row}
            onOpen={onOpenRow}
            hintID={hintIDs[row.opens ?? 'pair']}
          />
        ))}
      </View>
      {/* The web has no hints. There the rows point to these instead. */}
      <View style={styles.groupFigureHint}>
        <Text nativeID={hintIDs.pair}>{translate(OPENS_TEXT_PATHS.pair)}</Text>
        <Text nativeID={hintIDs.month}>
          {translate(OPENS_TEXT_PATHS.month)}
        </Text>
      </View>
    </StatCard>
  );
}

FigureCard.displayName = 'FigureCard';

export default FigureCard;
