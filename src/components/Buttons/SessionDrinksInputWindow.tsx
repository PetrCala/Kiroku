import React, {useState, useRef, useEffect} from 'react';
import {Keyboard, TextInput, View} from 'react-native';
import {
  findDrinkNameTranslationKey,
  sumSessionDrinksOfType,
} from '@libs/DataHandling';
import * as DSUtils from '@src/libs/DrinkingSessionUtils';
import * as DS from '@userActions/DrinkingSession';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkKey,
} from '@src/types/onyx';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useResolvedPalette from '@hooks/useResolvedPalette';
import {
  DEFAULT_PALETTE_ID,
  getPaletteIdFromColors,
  isLightHex,
} from '@libs/SessionColorPalettes';
import {PressableWithoutFeedback} from '@components/Pressable';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import Log from '@libs/Log';
import CONST from '@src/CONST';

type SessionDrinksInputWindowProps = {
  /** The session whose drinks of `drinkKey` this input edits */
  session: DrinkingSession | undefined;

  /** Key of the drinking session */
  drinkKey: DrinkKey;

  /** ID of the drinking session */
  sessionId?: DrinkingSessionId;
};

function SessionDrinksInputWindow({
  session,
  drinkKey,
  sessionId,
}: SessionDrinksInputWindowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const preferences = useCurrentUserPreferences();
  const palette = useResolvedPalette(preferences);
  const isClassicPalette =
    getPaletteIdFromColors(palette) === DEFAULT_PALETTE_ID;
  const activeColor = isClassicPalette ? theme.appColor : palette.yellow;
  const highlightTextStyle = isLightHex(activeColor)
    ? styles.textBlack
    : styles.textWhite;
  const [shouldHighlight, setShouldHighlight] = useState<boolean>(false);
  const [inputValue, setInputValue] = useState<string>(
    sumSessionDrinksOfType(session, drinkKey).toString(),
  );
  const inputRef = useRef<TextInput>(null);

  /** Given a new numeric value, update the necessary hooks upstream.
   *
   * @param numericValue The value to handle.
   * @returnsvoid, the upstream hooks get updated
   */
  const handleNewNumericValue = (numericValue: number): void => {
    if (!preferences) {
      Log.warn('SessionDrinksInputWindow', 'No preferences');
      return;
    }
    let newValue: number = numericValue;
    if (Number.isNaN(newValue)) {
      newValue = 0;
    }
    const typeSum = parseFloat(inputValue);

    if (newValue === typeSum) {
      return;
    } // Do nothing if the value is the same

    const shouldAdd = newValue > typeSum;
    const numberToModify = Math.abs(newValue - typeSum);
    const action = shouldAdd
      ? CONST.DRINKS.ACTIONS.ADD
      : CONST.DRINKS.ACTIONS.REMOVE;
    DS.updateDrinks(
      sessionId,
      drinkKey,
      numberToModify,
      action,
      preferences.drinks_to_units,
    );
  };

  const handleKeyPress = (event: {nativeEvent: {key: string}}): void => {
    if (!preferences) {
      Log.warn('SessionDrinksInputWindow', 'No preferences or session');
      return;
    }

    let updatedValue = '0';
    const key = event.nativeEvent.key;

    if (key === 'Backspace') {
      if (inputValue.length > 1) {
        updatedValue = inputValue.slice(0, -1); // Longer than 1
      } else {
        updatedValue = '0';
      }
      if (inputValue !== '0') {
        setInputValue(updatedValue);
      }
    } else if (!Number.isNaN(Number(key))) {
      if (inputValue === '0') {
        updatedValue = key;
      } else if (inputValue.length < 2) {
        updatedValue = inputValue + key;
      } else {
        updatedValue = inputValue; // Same value
      }

      // Check that updatedValue is not greater than availableDrinks
      let numericValue = parseFloat(updatedValue);
      if (Number.isNaN(numericValue)) {
        numericValue = 0;
      }

      const inputValueNumeric = parseFloat(inputValue); // In case one digit is already input, adjust the availableDrinks for this digit

      const availableUnits = DSUtils.calculateAvailableUnits(
        session,
        preferences.drinks_to_units,
      );

      // if (numericValue > availableUnits + inputValueNumeric) {
      if (numericValue > availableUnits + inputValueNumeric) {
        return; // If the new value is greater than available units, do nothing.
      }

      setInputValue(updatedValue);
    }

    // Update drinks
    const numericValue = parseFloat(updatedValue);
    handleNewNumericValue(numericValue);
  };

  const handleContainerPress = () => {
    if (inputRef.current?.isFocused()) {
      // Hide keyboard
      Keyboard.dismiss();
      inputRef.current.blur();
    } else {
      // Focus keyboard
      inputRef.current?.focus();
    }
  };

  // Update input value when drinks change
  useEffect(() => {
    const newInputValue = sumSessionDrinksOfType(session, drinkKey).toString();
    setInputValue(newInputValue);
  }, [session, drinkKey]);

  useEffect(() => {
    if (sumSessionDrinksOfType(session, drinkKey) > 0) {
      setShouldHighlight(true);
    } else {
      setShouldHighlight(false);
    }
  }, [session, drinkKey]);

  if (!preferences) {
    return;
  }

  const drinkName = translate(findDrinkNameTranslationKey(drinkKey));

  return (
    <View style={[styles.alignItemsCenter, styles.justifyContentCenter]}>
      <PressableWithoutFeedback
        accessibilityLabel={translate('liveSessionScreen.drinkWithCount', {
          drink: drinkName,
          count: sumSessionDrinksOfType(session, drinkKey),
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={handleContainerPress}
        style={styles.sessionDrinksInputContainer(
          shouldHighlight ? activeColor : null,
        )}>
        <TextInput
          // The field reads out its own value, which is the count.
          accessibilityLabel={drinkName}
          ref={inputRef}
          style={[
            // A web <input> is ~200px wide by default and would cover the
            // minus button next to it.
            styles.w100,
            styles.textLarge,
            styles.textAlignCenter,
            styles.textBold,
            shouldHighlight ? highlightTextStyle : styles.textPlainColor,
          ]}
          value={inputValue}
          onKeyPress={handleKeyPress}
          keyboardType="numeric"
          caretHidden
          blurOnSubmit
          onSubmitEditing={() => inputRef.current && inputRef.current.blur()} // Hide keyboard
          maxLength={2}
        />
      </PressableWithoutFeedback>
    </View>
  );
}

export default SessionDrinksInputWindow;
