import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type StatCardProps = {
  /** Left out where the card opens with its own headline. */
  title?: string;

  /** What the figures leave out or how they're counted, under everything else. */
  footnote?: string;

  children: ReactNode;
  testID: string;
};

/** The one card of the Statistics screen: a title, what it says, a footnote. */
function StatCard({title, footnote, children, testID}: StatCardProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.statsCard} testID={testID}>
      {!!title && (
        <Text
          style={[styles.statsCardTitle, styles.mb1]}
          role={CONST.ROLE.HEADING}>
          {title}
        </Text>
      )}
      {children}
      {!!footnote && (
        <Text style={[styles.statsNote, styles.mt2]}>{footnote}</Text>
      )}
    </View>
  );
}

StatCard.displayName = 'StatCard';

export default StatCard;
export type {StatCardProps};
