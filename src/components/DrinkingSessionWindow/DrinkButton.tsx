import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import RecapDrinkIcon from '@components/MorningRecap/RecapDrinkIcon';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import DrinkButtonCount from './DrinkButtonCount';
import type {DrinkButtonDensity} from './drinkButtonDensity';

const ROW_ICON_SIZE = 26;
const ROW_ICON_SIZE_TINY = 22;
const ROW_SIGN_SIZE = 16;
const TILE_ICON_SIZE = 38;
const TILE_ICON_SIZE_SHORT = 30;
const TILE_ICON_SIZE_TINY = 22;
const TILE_SIGN_SIZE = 13;
const TILE_SIGN_SIZE_TINY = 11;
const WIDE_ICON_SIZE = 24;

/** A row of the rows, a tile, or the tiles' last button across both columns. */
type DrinkButtonShape = 'row' | 'tile' | 'wide';

type DrinkButtonProps = {
  drinkKey: DrinkKey;

  /** What's written on it */
  name: string;

  /** The size and strength the next drink is logged at, when they aren't the
   *  type's own */
  servingLabel?: string;

  /** How many drinks of the type the session has */
  count: number;

  /** What a screen reader says: the drink, its count and what a tap does */
  accessibilityLabel: string;

  shape: DrinkButtonShape;

  density: DrinkButtonDensity;

  /** A tap takes one away */
  isMinus: boolean;

  /** There's nothing to take away, or no room for one more: the button is
   *  dimmed, and a tap does nothing. */
  isDisabled: boolean;

  onPress: () => void;
};

/**
 * A drink type on the session screen. A tap anywhere on it logs one, and three
 * quick taps log three.
 */
function DrinkButton({
  drinkKey,
  name,
  servingLabel,
  count,
  accessibilityLabel,
  shape,
  density: {isShort, isTiny},
  isMinus,
  isDisabled,
  onPress,
}: DrinkButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  const disabledStyle = isMinus
    ? styles.drinkButtonEmpty
    : styles.buttonOpacityDisabled;

  const renderSign = (size: number, style: StyleProp<ViewStyle>) => (
    <View style={[style, isMinus && styles.drinkButtonSignMinus]}>
      <Icon
        src={isMinus ? KirokuIcons.Minus : KirokuIcons.Plus}
        width={size}
        height={size}
        fill={isMinus ? theme.danger : theme.text}
      />
    </View>
  );

  const renderTexts = (
    nameStyle: React.ComponentProps<typeof Text>['style'],
  ) => (
    <>
      <Text numberOfLines={1} style={[styles.drinkButtonName, nameStyle]}>
        {name}
      </Text>
      {!!servingLabel && (
        <Text
          numberOfLines={1}
          style={[
            styles.drinkButtonServing,
            isTiny && shape !== 'row' && styles.drinkButtonServingTiny,
          ]}
          testID={`session-one-tap-serving-${drinkKey}`}>
          {servingLabel}
        </Text>
      )}
    </>
  );

  const countPill = (
    <DrinkButtonCount
      count={count}
      isLarge={shape !== 'row' && !isTiny}
      testID={`session-one-tap-count-${drinkKey}`}
    />
  );
  const roundSign = renderSign(isTiny ? TILE_SIGN_SIZE_TINY : TILE_SIGN_SIZE, [
    styles.drinkButtonRoundSign,
    isTiny && styles.drinkButtonRoundSignTiny,
  ]);

  const getTileIconSize = () => {
    if (isTiny) {
      return TILE_ICON_SIZE_TINY;
    }
    return isShort ? TILE_ICON_SIZE_SHORT : TILE_ICON_SIZE;
  };

  const renderContent = () => {
    if (shape === 'row') {
      return (
        <>
          <View style={styles.drinkButtonRowIcon}>
            <RecapDrinkIcon
              drinkKey={drinkKey}
              size={isTiny ? ROW_ICON_SIZE_TINY : ROW_ICON_SIZE}
              fill={theme.text}
            />
          </View>
          <View style={styles.drinkButtonTexts}>
            {renderTexts(isTiny && styles.drinkButtonRowNameTiny)}
          </View>
          {countPill}
          <View style={styles.drinkButtonRowSignSpace}>
            {renderSign(ROW_SIGN_SIZE, styles.drinkButtonRowSign)}
          </View>
        </>
      );
    }
    if (shape === 'wide') {
      return (
        <>
          <RecapDrinkIcon
            drinkKey={drinkKey}
            size={WIDE_ICON_SIZE}
            fill={theme.text}
          />
          <View style={styles.drinkButtonTexts}>
            {renderTexts(styles.drinkButtonWideName)}
          </View>
          {countPill}
          {roundSign}
        </>
      );
    }
    return (
      <>
        <RecapDrinkIcon
          drinkKey={drinkKey}
          size={getTileIconSize()}
          fill={theme.text}
        />
        <View style={styles.drinkButtonTileTexts}>
          {renderTexts([
            isShort && styles.drinkButtonTileNameShort,
            isTiny && styles.drinkButtonTileNameTiny,
          ])}
        </View>
        <View
          style={[
            styles.drinkButtonTileCorner,
            isTiny && styles.drinkButtonTileCornerTiny,
          ]}>
          {countPill}
          {roundSign}
        </View>
      </>
    );
  };

  const shapeStyles = {
    row: styles.drinkButtonRow,
    tile: [styles.drinkButtonTile, isTiny && styles.drinkButtonTileTiny],
    wide: [styles.drinkButtonWide, isTiny && styles.drinkButtonWideTiny],
  };

  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      role={CONST.ROLE.BUTTON}
      // The first one stops the press, and only the second tells a screen reader.
      disabled={isDisabled}
      fullDisabled={isDisabled}
      shouldAllowRapidPresses
      onPress={onPress}
      wrapperStyle={shape === 'wide' ? undefined : styles.drinkButtonShare}
      style={[shapeStyles[shape], isDisabled && disabledStyle]}
      testID={`session-one-tap-${drinkKey}`}>
      {renderContent()}
    </PressableWithFeedback>
  );
}

DrinkButton.displayName = 'DrinkButton';

export default DrinkButton;
export type {DrinkButtonProps, DrinkButtonShape};
