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
  peopleCount: number;

  /** How many drinks a tap logs, with those for people who aren't here yet */
  drinkCount: number;

  /** The drink it logs, as the add button names it to a screen reader */
  drinkLabel: string;

  /** Log the round */
  onPress: () => void;

  /** Whether another control continues the button on its right */
  hasStep: boolean;
};

/**
 * The `'button'` way to log a round (contract 2.6): beside the add button, one
 * tap logs the wheel's drink for everyone in the session. It is quieter and
 * narrower than Add, so a drink for the user alone stays what the panel is
 * about, and it says how many people it is for before it is tapped.
 */
function RoundButton({
  peopleCount,
  drinkCount,
  drinkLabel,
  onPress,
  hasStep,
}: RoundButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('sharedSessionTable.roundButtonLabel', {
        drink: drinkLabel,
        count: drinkCount,
      })}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={[styles.roundButton, hasStep && styles.roundButtonWithStep]}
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
          {peopleCount}
        </Text>
      </View>
    </PressableWithFeedback>
  );
}

RoundButton.displayName = 'RoundButton';

export default RoundButton;
export type {RoundButtonProps};
