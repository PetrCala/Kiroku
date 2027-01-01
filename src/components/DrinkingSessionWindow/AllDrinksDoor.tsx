import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

const CHEVRON_SIZE = 16;

type AllDrinksDoorProps = {
  /** How many drinks the session holds, which is not how many rows they take */
  count: number;

  /** Open the sheet of every drink */
  onPress: () => void;
};

/** "All 5": the way from the session screen to every drink of the session. */
function AllDrinksDoor({count, onPress}: AllDrinksDoorProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('liveSessionScreen.showAllDrinksLabel', {
        count,
      })}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={styles.sessionDrinkStripDoor}
      testID="session-drinks-door">
      <Text style={styles.sessionDrinkStripDoorText}>
        {translate('liveSessionScreen.showAllDrinks', {count})}
      </Text>
      <Icon
        src={KirokuIcons.ArrowRight}
        fill={theme.icon}
        width={CHEVRON_SIZE}
        height={CHEVRON_SIZE}
      />
    </PressableWithFeedback>
  );
}

AllDrinksDoor.displayName = 'AllDrinksDoor';

export default AllDrinksDoor;
export type {AllDrinksDoorProps};
