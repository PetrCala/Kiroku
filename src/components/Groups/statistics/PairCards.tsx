import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import FigureLegend from './FigureLegend';
import PersonFigures from './PersonFigures';
import {OPENS_TEXT_PATHS} from './PersonRow';
import SpokenRow from './SpokenRow';
import type {CardText, RowText} from './words';

type PairRowProps = {
  row: RowText;

  /** Where somebody is who compares only the month. Nothing else opens here */
  onOpenMonth: () => void;
};

/** One of the two on a card: no photo, as both are right above. */
function PairRow({row, onOpenMonth}: PairRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {userID, spoken, opens} = row;
  const testID = `group-statistics-pair-row-${userID}`;
  const figures = <PersonFigures row={row} hasLargeFigure />;

  return opens === 'month' ? (
    <PressableWithFeedback
      accessibilityLabel={spoken}
      accessibilityHint={translate(OPENS_TEXT_PATHS.month)}
      role={CONST.ROLE.BUTTON}
      onPress={onOpenMonth}
      style={[
        styles.groupPairRow,
        styles.flexRow,
        styles.alignItemsCenter,
        styles.gap2,
      ]}
      testID={testID}>
      <View style={styles.flex1}>{figures}</View>
      <Icon
        src={KirokuIcons.ArrowRight}
        width={variables.iconSizeExtraSmall}
        height={variables.iconSizeExtraSmall}
        fill={theme.icon}
      />
    </PressableWithFeedback>
  ) : (
    <SpokenRow spoken={spoken} style={styles.groupPairRow} testID={testID}>
      {figures}
    </SpokenRow>
  );
}

type PairCardsProps = {
  /** A card for each figure, all with the same two rows, the user's own first */
  cards: readonly CardText[];

  /** Whether the other one compares only days, and that's why there's one card */
  isOtherDaysOnly: boolean;
  onOpenMonth: () => void;
};

/**
 * The user and one other person side by side (docs/group-statistics.md, 4.3):
 * who they are, what the bars stand for, and a card for each figure. It's in the
 * sheet that a row opens, and on the screen itself where there are only two.
 */
function PairCards({cards, isOtherDaysOnly, onOpenMonth}: PairCardsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [me, other] = cards.at(0)?.rows ?? [];
  if (!me || !other) {
    return null;
  }
  // The same for every card. One that has both bars says what both stand for.
  const legend = (cards.find(card => card.legend?.before) ?? cards.at(0))
    ?.legend;

  return (
    <View testID="group-statistics-pair">
      <View
        accessible
        role={CONST.ROLE.HEADING}
        accessibilityLabel={translate('groups.statistics.pair.title', {
          displayName: other.name,
        })}
        style={styles.groupPairHeader}>
        <View style={styles.groupPairPerson}>
          <ProfileImage photoUrl={me.photoUrl} style={styles.groupPairPhoto} />
          <Text
            style={[styles.statsCardTitle, styles.groupPairName]}
            numberOfLines={2}>
            {me.name}
          </Text>
        </View>
        <Text style={styles.statsNote}>&</Text>
        <View style={[styles.groupPairPerson, styles.groupPairPersonEnd]}>
          <Text
            style={[
              styles.statsCardTitle,
              styles.groupPairName,
              styles.textAlignRight,
            ]}
            numberOfLines={2}>
            {other.name}
          </Text>
          <ProfileImage
            photoUrl={other.photoUrl}
            style={styles.groupPairPhoto}
          />
        </View>
      </View>
      {!!legend && (
        <View style={styles.groupPairLegend}>
          <FigureLegend legend={legend} />
        </View>
      )}
      {cards.map(({figure, rows}) => (
        <StatCard
          key={figure}
          title={translate(
            `groups.statistics.cards.${figure === 'drinks' ? 'drinksOfTwo' : figure}`,
          )}
          testID={`group-statistics-pair-${figure}`}>
          {rows.map(row => (
            <PairRow key={row.userID} row={row} onOpenMonth={onOpenMonth} />
          ))}
        </StatCard>
      ))}
      {!!isOtherDaysOnly && (
        <Text
          style={[styles.statsNote, styles.statsAfterword]}
          testID="group-statistics-pair-days-only">
          {translate('groups.statistics.pair.daysOnly', {
            displayName: other.name,
          })}
        </Text>
      )}
    </View>
  );
}

PairRow.displayName = 'PairRow';
PairCards.displayName = 'PairCards';

export default PairCards;
