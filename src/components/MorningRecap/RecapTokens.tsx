import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {RecapDrinkCount} from '@src/languages/params';
import type {DrinkKey} from '@src/types/onyx';
import {getTokenWidth} from './recapDensity';
import type {RecapDensity} from './recapDensity';
import RecapDrinkIcon from './RecapDrinkIcon';

const ICON_SIZE = 15;
const MINUS_ICON_SIZE = 10;

type RecapTokensProps = {
  /** What was added in this stretch, each type once, in the order of the chips */
  tokens: RecapDrinkCount[];

  density: RecapDensity;

  onTakeBack: (drinkKey: DrinkKey) => void;
};

/**
 * What was added in this stretch. A tap takes one back. The row is always there
 * and always as high, so nothing under or above it moves.
 */
function RecapTokens({
  tokens,
  density: {contentWidth, isShort},
  onTakeBack,
}: RecapTokensProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const width = getTokenWidth(tokens.length, contentWidth);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.recapTokens, isShort && styles.recapTokensShort]}
      contentContainerStyle={styles.recapTokensContent}
      testID="recap-tokens">
      {tokens.length === 0 && (
        <Text numberOfLines={1} style={styles.recapNote}>
          {translate('morningRecap.question.nothingAdded')}
        </Text>
      )}
      {tokens.map(({key, count}) => (
        <PressableWithFeedback
          key={key}
          onPress={() => onTakeBack(key)}
          role={CONST.ROLE.BUTTON}
          accessibilityLabel={translate('morningRecap.question.takeBack', {
            drinkKey: key,
            count,
          })}
          style={[styles.recapToken, StyleUtils.getWidthStyle(width)]}
          testID={`recap-token-${key}`}>
          <RecapDrinkIcon
            drinkKey={key}
            size={ICON_SIZE}
            fill={theme.recapAccent}
          />
          <Text style={styles.recapTokenText}>{count}</Text>
          <Icon
            src={KirokuIcons.Minus}
            width={MINUS_ICON_SIZE}
            height={MINUS_ICON_SIZE}
            fill={theme.textSupporting}
          />
        </PressableWithFeedback>
      ))}
    </ScrollView>
  );
}

RecapTokens.displayName = 'RecapTokens';

export default RecapTokens;
export type {RecapTokensProps};
