import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {FigureText, RowText} from './words';

type FigureBarsProps = Pick<FigureText, 'nowPart' | 'beforePart'> & {
  isMine: boolean;
};

/**
 * This period over the one before, on one scale for the whole card. They differ
 * by how thick they are and not only by colour. A 0 has no bar.
 */
function FigureBars({nowPart, beforePart, isMine}: FigureBarsProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.groupFigureBars}>
      <View style={styles.groupFigureBarPlace}>
        {nowPart > 0 && (
          <View
            style={[
              styles.groupFigureBarNow,
              isMine && styles.groupFigureBarMine,
              styles.groupFigureBarLength(nowPart),
            ]}
          />
        )}
      </View>
      {beforePart !== undefined && beforePart > 0 && (
        <View
          style={[
            styles.groupFigureBarBefore,
            styles.groupFigureBarLength(beforePart),
          ]}
        />
      )}
    </View>
  );
}

type PersonFiguresProps = {
  row: RowText;

  /** Side by side the figures are what the card is about, so they're larger */
  hasLargeFigure?: boolean;
};

/**
 * Somebody's name with their figure and bars, or with what there is to say in
 * place of one. The same in the list and side by side. Whoever draws it gives a
 * screen reader the whole row at once (`RowText.spoken`).
 */
function PersonFigures({row, hasLargeFigure = false}: PersonFiguresProps) {
  const styles = useThemeStyles();
  const {name, isMe, since, figure, text, userID} = row;

  return (
    <>
      <View style={styles.groupFigureTexts}>
        <View style={styles.flexShrink1}>
          <Text
            style={[styles.statsText, isMe && styles.textStrong]}
            numberOfLines={1}>
            {name}
          </Text>
          {!!since && (
            <Text
              style={styles.statsNote}
              testID={`group-statistics-since-${userID}`}>
              {since}
            </Text>
          )}
        </View>
        {!!figure && (
          <View style={styles.groupFigureTexts}>
            {!!figure.before && (
              <Text
                style={styles.statsNote}
                testID={`group-statistics-before-${userID}`}>
                {figure.before}
              </Text>
            )}
            <Text
              style={
                hasLargeFigure ? styles.groupPairFigure : styles.statsCardTitle
              }
              testID={`group-statistics-now-${userID}`}>
              {figure.now}
            </Text>
          </View>
        )}
        {!!text && (
          <Text
            style={styles.statsNote}
            testID={`group-statistics-text-${userID}`}>
            {text}
          </Text>
        )}
      </View>
      {!!figure && (
        <FigureBars
          nowPart={figure.nowPart}
          beforePart={figure.beforePart}
          isMine={isMe}
        />
      )}
    </>
  );
}

FigureBars.displayName = 'FigureBars';
PersonFigures.displayName = 'PersonFigures';

export default PersonFigures;
