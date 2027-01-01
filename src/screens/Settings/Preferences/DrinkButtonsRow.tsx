import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useDrinkButtonsLayout from '@hooks/useDrinkButtonsLayout';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';

const LAYOUTS = Object.values(CONST.SESSION.DRINK_BUTTONS_LAYOUTS);

/**
 * "Drink buttons: Rows or Tiles" (docs/one-tap-logging.md), kept on this device.
 */
function DrinkButtonsRow() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const [chosen, choose] = useDrinkButtonsLayout();

  return (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.justifyContentBetween,
        styles.gap2,
        styles.mt3,
      ]}
      testID="drink-buttons-row">
      <Text style={[styles.textNormal, styles.flex1]}>
        {translate('preferencesScreen.drinkButtons.label')}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={translate('preferencesScreen.drinkButtons.label')}
        style={[styles.flexRow, styles.gap2]}>
        {LAYOUTS.map(layout => {
          const isChosen = layout === chosen;
          const label = translate(`preferencesScreen.drinkButtons.${layout}`);
          return (
            <PressableWithFeedback
              key={layout}
              accessibilityLabel={label}
              accessibilityRole="radio"
              accessibilityState={{checked: isChosen}}
              onPress={() => choose(layout)}
              style={[
                styles.filterPill,
                styles.drinkButtonsLayoutPill,
                isChosen && styles.filterPillSelected,
              ]}
              testID={`drink-buttons-${layout}`}>
              <Text
                color={isChosen ? theme.textOnBrand : theme.text}
                fontSize={variables.filterPillFontSize}>
                {label}
              </Text>
            </PressableWithFeedback>
          );
        })}
      </View>
    </View>
  );
}

DrinkButtonsRow.displayName = 'DrinkButtonsRow';

export default DrinkButtonsRow;
