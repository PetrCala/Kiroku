import React, {useCallback, useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import isEqual from 'lodash/isEqual';
import sortBy from 'lodash/sortBy';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import useThemeStyles from '@hooks/useThemeStyles';
import useLocalize from '@hooks/useLocalize';
import DrinkData from '@libs/DrinkData';
import * as DS from '@userActions/DrinkingSession';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import useAddDrinks from '@hooks/useAddDrinks';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {putPickedFirst} from '@libs/UsualDrinks';
import CONST from '@src/CONST';
import useTheme from '@hooks/useTheme';
import * as KirokuIcons from './Icon/KirokuIcons';
import Icon from './Icon';
import SessionDrinksInputWindow from './Buttons/SessionDrinksInputWindow';
import Button from './Button';
import Text from './Text';

type DrinkTypesViewProps = {
  /** The session to render */
  session: DrinkingSession;
};

/**
 * One stepper per drink type: the drink controls of the legacy session
 * screen. A session with the capture UI logs drinks from `AddDrinkPanel`.
 *
 * The user's usual drinks come first, as picked, and the rest keep the fixed
 * order. A pick changed on another device moves no row while the list is on
 * screen; it's taken up when `useRankedDrinkKeys` would take it up. Their usual
 * servings don't apply: this screen has no servings to show.
 */
function DrinkTypesView({session}: DrinkTypesViewProps) {
  const {translate} = useLocalize();
  const preferences = useCurrentUserPreferences();
  const styles = useThemeStyles();
  const theme = useTheme();
  const usualDrinks = useUsualDrinks();
  const latestOrder = useRef(usualDrinks?.order ?? []);
  useEffect(() => {
    latestOrder.current = usualDrinks?.order ?? [];
  });
  const [pickedKeys, setPickedKeys] = useState(usualDrinks?.order ?? []);
  const reRank = useCallback(() => {
    const next = latestOrder.current;
    setPickedKeys(current => (isEqual(current, next) ? current : next));
  }, []);
  useFocusEffect(reRank);
  useAppFocusEvent(reRank);
  const sessionID = session?.id;
  const hasPick = usualDrinks !== undefined;
  useEffect(() => {
    reRank();
  }, [sessionID, hasPick, reRank]);

  const drinkKeys = putPickedFirst(
    pickedKeys,
    DrinkData.map(({key}) => key),
  );
  const drinks = sortBy(DrinkData, ({key}) => drinkKeys.indexOf(key));

  const handleAddDrinks = useAddDrinks(session);

  const handleRemoveDrinks = (drinkKey: DrinkKey, amount: number) => {
    DS.updateDrinks(
      session?.id,
      drinkKey,
      amount,
      CONST.DRINKS.ACTIONS.REMOVE,
      preferences?.drinks_to_units,
    );
  };

  return (
    <View style={[styles.w100, styles.pb1]}>
      <View
        style={[
          styles.drinkTypesViewTab,
          styles.borderTop,
          styles.borderColorTheme,
        ]}>
        <Text style={styles.headerText}>
          {translate('liveSessionScreen.drinksConsumed')}
        </Text>
      </View>
      <View>
        {drinks.map(drink => {
          const drinkKey = drink.key;
          const iconSource = drink.icon;
          const drinkName = translate(findDrinkNameTranslationKey(drinkKey));
          const iconSize = drinkKey === CONST.DRINKS.KEYS.SMALL_BEER ? 22 : 28;

          return (
            <View
              key={drink.key}
              style={[
                styles.pv1,
                styles.mh3,
                styles.flexRow,
                styles.justifyContentCenter,
                styles.alignItemsCenter,
              ]}>
              <View style={styles.drinkTypesViewIconContainer}>
                <Icon
                  fill={theme.text}
                  src={iconSource}
                  height={iconSize}
                  width={iconSize}
                />
              </View>
              <Text style={[styles.flexGrow1, styles.ml1]}>{drinkName}</Text>
              <Button
                style={[styles.bgTransparent, styles.p1]}
                onPress={() => handleRemoveDrinks(drinkKey, 1)}
                icon={KirokuIcons.Minus}
                iconFill={theme.text}
                testID={`remove-drink-${drinkKey}`}
              />
              <SessionDrinksInputWindow
                session={session}
                drinkKey={drinkKey}
                sessionId={session?.id}
              />
              <Button
                style={[styles.bgTransparent, styles.p1]}
                onPress={() => handleAddDrinks(drinkKey, 1)}
                icon={KirokuIcons.Plus}
                iconFill={theme.text}
                testID={`add-drink-${drinkKey}`}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default DrinkTypesView;
export type {DrinkTypesViewProps};
