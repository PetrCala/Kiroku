import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type IconAsset from '@src/types/utils/IconAsset';
import type {DrinkButtonsMode} from './useDrinkButtonsMode';

const MINUS_SIZE = 12;
const PEOPLE_SIZE = 16;

type DrinkButtonsHeaderProps = {
  mode: DrinkButtonsMode | null;

  /** How many people a round would be for, or `undefined` when none can be
   *  logged */
  roundCount?: number;

  isTiny: boolean;

  /** A press of one of the pills: turn a mode on, or off */
  onModeChange: (mode: DrinkButtonsMode | null) => void;
};

type PillProps = {
  label: string;
  accessibilityLabel?: string;
  icon?: IconAsset;
  iconSize?: number;
  isOn?: boolean;
  isTiny: boolean;
  onPress: () => void;
  testID: string;
};

function Pill({
  label,
  accessibilityLabel = label,
  icon,
  iconSize,
  isOn = false,
  isTiny,
  onPress,
  testID,
}: PillProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      role={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={[
        styles.drinkButtonsPill,
        isTiny && styles.drinkButtonsPillTiny,
        isOn && styles.drinkButtonsPillOn,
      ]}
      testID={testID}>
      {!!icon && (
        <Icon src={icon} width={iconSize} height={iconSize} fill={theme.text} />
      )}
      <Text
        numberOfLines={1}
        style={[
          styles.drinkButtonsPillText,
          isOn && styles.drinkButtonsPillTextOn,
        ]}>
        {label}
      </Text>
    </PressableWithFeedback>
  );
}

/**
 * The line over the drink buttons: what they are, or what a tap on one does
 * while it isn't "add one", and the pills that change that. While one is on, the
 * other is away.
 */
function DrinkButtonsHeader({
  mode,
  roundCount,
  isTiny,
  onModeChange,
}: DrinkButtonsHeaderProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const renderPills = () => {
    if (mode === 'takeBack') {
      return (
        <Pill
          label={translate('common.done')}
          isOn
          isTiny={isTiny}
          onPress={() => onModeChange(null)}
          testID="session-take-back"
        />
      );
    }
    if (mode === 'round') {
      return (
        <Pill
          label={translate('common.cancel')}
          isTiny={isTiny}
          onPress={() => onModeChange(null)}
          testID="session-one-tap-round"
        />
      );
    }
    return (
      <>
        {roundCount !== undefined && (
          <Pill
            label={`${translate('sharedSessionTable.round')} ${roundCount}`}
            icon={KirokuIcons.Users}
            iconSize={PEOPLE_SIZE}
            isTiny={isTiny}
            onPress={() => onModeChange('round')}
            testID="session-one-tap-round"
          />
        )}
        <Pill
          label={translate('oneTapLogging.takeBack')}
          icon={KirokuIcons.Minus}
          iconSize={MINUS_SIZE}
          isTiny={isTiny}
          onPress={() => onModeChange('takeBack')}
          testID="session-take-back"
        />
      </>
    );
  };

  return (
    <View
      style={[
        styles.drinkButtonsHeader,
        isTiny && styles.drinkButtonsHeaderTiny,
      ]}>
      {/* One view for both, so that a change is read out. */}
      <View accessibilityLiveRegion="polite" style={styles.drinkButtonTexts}>
        {mode ? (
          <Text
            numberOfLines={2}
            style={styles.drinkButtonsHint}
            testID="session-one-tap-hint">
            {translate(
              mode === 'takeBack'
                ? 'oneTapLogging.takeBackHint'
                : 'oneTapLogging.roundHint',
            )}
          </Text>
        ) : (
          <Text numberOfLines={1} style={styles.microCapsLabel}>
            {translate('oneTapLogging.drinks')}
          </Text>
        )}
      </View>
      {renderPills()}
    </View>
  );
}

DrinkButtonsHeader.displayName = 'DrinkButtonsHeader';

export default DrinkButtonsHeader;
export type {DrinkButtonsHeaderProps};
