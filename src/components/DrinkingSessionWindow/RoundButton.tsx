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

const PEOPLE_ICON_SIZE = 18;

type RoundButtonProps = {
  /** How many people at the table get a drink */
  count: number;

  /** The drink it logs, as the add button names it to a screen reader */
  drinkLabel: string;

  /** Whether there is nothing to log yet: the serving is still being typed */
  isDisabled?: boolean;

  /** Log the round */
  onPress: () => void;
};

/**
 * Logs a round (contract 2.6): to the left of the add button, one tap logs the
 * wheel's drink for everyone in the session. It is quieter and narrower than
 * Add, so a drink for the user alone stays what the panel is about, and it says
 * how many people it is for before it is tapped.
 */
function RoundButton({
  count,
  drinkLabel,
  isDisabled = false,
  onPress,
}: RoundButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('sharedSessionTable.roundButtonLabel', {
        drink: drinkLabel,
        count,
      })}
      accessibilityRole={CONST.ROLE.BUTTON}
      disabled={isDisabled}
      onPress={onPress}
      style={[styles.roundButton, isDisabled && styles.addDrinkButtonDisabled]}
      testID="session-add-round">
      <Text style={styles.roundButtonText} numberOfLines={1}>
        {translate('sharedSessionTable.round')}
      </Text>
      <View style={styles.roundButtonPeople}>
        <Icon
          src={KirokuIcons.Users}
          width={PEOPLE_ICON_SIZE}
          height={PEOPLE_ICON_SIZE}
          fill={theme.icon}
        />
        <Text style={styles.roundButtonCount} testID="session-round-count">
          {count}
        </Text>
      </View>
    </PressableWithFeedback>
  );
}

RoundButton.displayName = 'RoundButton';

export default RoundButton;
export type {RoundButtonProps};
