import React, {useRef} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import type {RecapDensity} from './recapDensity';
import RecapDrinkIcon from './RecapDrinkIcon';

const ICON_SIZE = 28;
const ICON_SIZE_SHORT = 24;
const ICON_SIZE_FLAT = 22;
const PLUS_ICON_SIZE = 10;

type RecapDrinkChipProps = {
  drinkKey: DrinkKey;

  /** What's written on it */
  name: string;

  /** How many were added here */
  count: number;

  /** One more wouldn't fit in the session. The chip is dimmed, and a tap on it does nothing. */
  isFull: boolean;

  /** A low row across the whole width, for "Something else" */
  isFlat?: boolean;

  density: RecapDensity;

  onAdd: (drinkKey: DrinkKey) => void;

  /** The finger is down. What's added drops from this view. */
  onTouch?: (chip: View) => void;
};

/** One drink type to tap. Every tap adds one. */
function RecapDrinkChip({
  drinkKey,
  name,
  count,
  isFull,
  isFlat = false,
  density: {isNarrow, isShort},
  onAdd,
  onTouch,
}: RecapDrinkChipProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const chipRef = useRef<View>(null);
  const tallIconSize = isShort ? ICON_SIZE_SHORT : ICON_SIZE;

  return (
    <PressableWithFeedback
      ref={chipRef}
      onPressIn={() => {
        if (!chipRef.current) {
          return;
        }
        onTouch?.(chipRef.current);
      }}
      onPress={() => onAdd(drinkKey)}
      role={CONST.ROLE.BUTTON}
      accessibilityLabel={translate('morningRecap.question.add', {
        drinkKey,
        count,
      })}
      // The first one stops the press, and only the second tells a screen reader.
      disabled={isFull}
      fullDisabled={isFull}
      wrapperStyle={styles.flex1}
      style={[
        styles.recapDrinkChip,
        isShort && styles.recapDrinkChipShort,
        isFlat && styles.recapDrinkChipFlat,
        isFull && styles.buttonOpacityDisabled,
      ]}
      testID={`recap-chip-${drinkKey}`}>
      <RecapDrinkIcon
        drinkKey={drinkKey}
        size={isFlat ? ICON_SIZE_FLAT : tallIconSize}
        fill={theme.text}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.recapDrinkChipName,
          isNarrow && !isFlat && styles.recapDrinkChipNameNarrow,
        ]}>
        {name}
      </Text>
      <View
        style={[
          styles.recapDrinkChipPlus,
          isFlat && styles.recapDrinkChipBadgeFlat,
        ]}>
        <Icon
          src={KirokuIcons.Plus}
          width={PLUS_ICON_SIZE}
          height={PLUS_ICON_SIZE}
          fill={theme.text}
        />
      </View>
      {count > 0 && (
        <View
          style={[
            styles.recapDrinkChipCount,
            isFlat && styles.recapDrinkChipBadgeFlat,
          ]}>
          <Text
            style={styles.recapDrinkChipCountText}
            testID={`recap-chip-count-${drinkKey}`}>
            {count}
          </Text>
        </View>
      )}
    </PressableWithFeedback>
  );
}

RecapDrinkChip.displayName = 'RecapDrinkChip';

export default RecapDrinkChip;
export type {RecapDrinkChipProps};
