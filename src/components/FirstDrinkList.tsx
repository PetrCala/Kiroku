import React, {useRef} from 'react';
import {View} from 'react-native';
import {addDrinksToSession} from '@hooks/useAddDrinks';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useStartSession from '@hooks/useStartSession';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import {
  getQuickAddServing,
  getServingLabelParams,
  getServingOverrides,
} from '@libs/SessionCapture';
import type {DrinkServing} from '@libs/SessionEntries';
import {getFirstDrinkKeys} from '@libs/UsualDrinks';
import * as App from '@userActions/App';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import DrinkTypeIcon from './DrinkTypeIcon';
import Icon from './Icon';
import * as KirokuIcons from './Icon/KirokuIcons';
import {PressableWithFeedback} from './Pressable';
import Text from './Text';

type FirstDrinkRowProps = {
  drinkKey: DrinkKey;

  /** What a tap logs. Left out where servings aren't used. */
  serving?: DrinkServing;

  onPress: () => void;
};

function FirstDrinkRow({drinkKey, serving, onPress}: FirstDrinkRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const drinkName = translate(findDrinkNameTranslationKey(drinkKey));
  const servingParams = serving ? getServingLabelParams(serving) : undefined;

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('homeScreen.firstDrink.startWith', {
        drink: servingParams
          ? `${drinkName}, ${translate('liveSessionScreen.serving', servingParams)}`
          : drinkName,
      })}
      role={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={[styles.drinkCard, styles.drinkCardRow]}
      hoverStyle={styles.drinkCardHovered}
      testID={`first-drink-${drinkKey}`}>
      <DrinkTypeIcon drinkKey={drinkKey} />
      <View style={styles.drinkCardLabel}>
        <Text style={styles.drinkCardName} numberOfLines={1}>
          {drinkName}
        </Text>
        {!!servingParams && (
          <Text
            style={[styles.drinkCardServing, styles.drinkCardServingText]}
            numberOfLines={1}>
            {translate('usualDrinks.serving', servingParams)}
          </Text>
        )}
      </View>
      <View style={styles.drinkCardPlus}>
        <Icon
          src={KirokuIcons.Plus}
          width={variables.iconSizeSmall}
          height={variables.iconSizeSmall}
          fill={theme.textOnBrand}
        />
      </View>
    </PressableWithFeedback>
  );
}

type TextButtonProps = {
  text: string;

  onPress: () => void;

  testID: string;
};

function TextButton({text, onPress, testID}: TextButtonProps) {
  const styles = useThemeStyles();

  return (
    <PressableWithFeedback
      accessibilityLabel={text}
      role={CONST.ROLE.BUTTON}
      onPress={onPress}
      style={styles.firstDrinkTextButton}
      testID={testID}>
      <Text style={styles.firstDrinkTextButtonText}>{text}</Text>
    </PressableWithFeedback>
  );
}

/**
 * Home before the first session: the user's usual drinks, or the likeliest
 * ones, each starting a live session with that drink in it. Under them the two
 * other ways to begin, a session with nothing in it and one from an earlier
 * night.
 */
function FirstDrinkList() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const usualDrinks = useUsualDrinks();
  const preferences = useCurrentUserPreferences();
  // A new session has servings exactly when this is on.
  const hasServings = useFeatureFlag('SESSIONS_V2_SCHEMA');
  const {startLiveDrinkingSession, createEditDrinkingSession} =
    useStartSession();
  const isStarting = useRef(false);

  /** One start at a time, whichever button it came from. */
  const startOnce = (start: () => Promise<void>) => {
    if (isStarting.current) {
      return;
    }
    isStarting.current = true;
    start().finally(() => {
      isStarting.current = false;
    });
  };

  const startLive = async (drinkKey?: DrinkKey) => {
    const isOpened = await startLiveDrinkingSession(session => {
      if (!drinkKey) {
        return;
      }
      addDrinksToSession(
        session,
        preferences,
        drinkKey,
        1,
        getServingOverrides(
          drinkKey,
          getQuickAddServing(undefined, drinkKey, undefined, usualDrinks),
        ),
      );
    });
    if (!isOpened) {
      // The session screen takes the loading text away, and it isn't coming.
      await App.setLoadingText(null);
    }
  };

  return (
    <View style={[styles.drinkCardColumn, styles.pt5]} testID="first-drinks">
      <View style={[styles.ph1, styles.mb4]}>
        <Text style={styles.textHeadlineH1}>
          {translate('homeScreen.firstDrink.title')}
        </Text>
        <Text style={[styles.textNormal, styles.mt2]}>
          {translate('homeScreen.firstDrink.description')}
        </Text>
      </View>
      <View style={styles.drinkCardList}>
        {getFirstDrinkKeys(usualDrinks).map(drinkKey => (
          <FirstDrinkRow
            key={drinkKey}
            drinkKey={drinkKey}
            serving={
              hasServings
                ? getQuickAddServing(
                    undefined,
                    drinkKey,
                    undefined,
                    usualDrinks,
                  )
                : undefined
            }
            onPress={() => startOnce(() => startLive(drinkKey))}
          />
        ))}
      </View>
      <View style={styles.firstDrinkTextButtons}>
        <TextButton
          text={translate('homeScreen.firstDrink.somethingElse')}
          onPress={() => startOnce(() => startLive())}
          testID="first-drink-something-else"
        />
        <TextButton
          text={translate('homeScreen.firstDrink.addPastNight')}
          onPress={() => startOnce(createEditDrinkingSession)}
          testID="first-drink-past-night"
        />
      </View>
    </View>
  );
}

FirstDrinkList.displayName = 'FirstDrinkList';

export default FirstDrinkList;
