import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useAddDrinks from '@hooks/useAddDrinks';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useUsualDrinkKeys from '@hooks/useUsualDrinkKeys';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import DrinkData from '@libs/DrinkData';
import {
  getQuickAddServing,
  getSameAgainDrink,
  getServingLabelParams,
  getServingOverrides,
} from '@libs/SessionCapture';
import type {DrinkServing} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import AllDrinksSheet from './AllDrinksSheet';

const USUAL_ICON_SIZE = 24;
const SAME_AGAIN_ICON_SIZE = 34;
const SAME_AGAIN_PLUS_SIZE = 18;
const ALL_ICON_SIZE = 20;
/** Small beer shares the beer icon; it is drawn this much smaller to tell them apart. */
const SMALL_BEER_ICON_SCALE = 0.8;
const MINUTE_MS = 60_000;

type CaptureBarProps = {
  /** The session drinks are logged into */
  session: DrinkingSession;

  /** Called with the drink a tap just logged */
  onDrinkAdded?: (added: {entryId: SessionEntryId; drinkKey: DrinkKey}) => void;
};

function drinkIcon(drinkKey: DrinkKey) {
  return DrinkData.find(drink => drink.key === drinkKey)?.icon;
}

function drinkIconSize(drinkKey: DrinkKey, size: number): number {
  return drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
    ? Math.round(size * SMALL_BEER_ICON_SCALE)
    : size;
}

/**
 * Where drinks are logged on the session screen: docked at the bottom, one tap
 * per drink, no questions asked.
 *
 * - The big button logs the latest drink again, serving included. Most drinks
 *   repeat the one before, so the most likely tap is the biggest target.
 * - The row above holds the user's four usual drink types. They keep their
 *   place for the whole session (`useUsualDrinkKeys`), each shows the serving
 *   it adds, and that serving follows the last one had of the type tonight.
 * - "All" opens every type with its servings, and earlier times, for the
 *   drink the buttons do not cover.
 *
 * Detail comes after the tap, on the logged drink, never before it.
 */
function CaptureBar({session, onDrinkAdded}: CaptureBarProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const addDrinks = useAddDrinks(session);
  const usualDrinkKeys = useUsualDrinkKeys(session);
  const [isAllDrinksVisible, setIsAllDrinksVisible] = useState(false);

  const sameAgain = getSameAgainDrink(session, usualDrinkKeys);

  const addDrink = (
    drinkKey: DrinkKey,
    serving: DrinkServing | undefined,
    minutesAgo = 0,
  ) => {
    const added = addDrinks(drinkKey, 1, {
      ...getServingOverrides(drinkKey, serving),
      ...(minutesAgo > 0
        ? {ts: DateUtils.getServerTime() - minutesAgo * MINUTE_MS}
        : {}),
    });
    if (added?.entryId) {
      onDrinkAdded?.({entryId: added.entryId, drinkKey});
    }
  };

  const servingLabel = (serving: DrinkServing | undefined) =>
    serving
      ? translate('liveSessionScreen.serving', getServingLabelParams(serving))
      : '';

  const addLabel = (drinkKey: DrinkKey, serving: DrinkServing | undefined) =>
    translate('liveSessionScreen.addDrinkWithServing', {
      drink: translate(findDrinkNameTranslationKey(drinkKey)),
      serving: servingLabel(serving),
    });

  const sameAgainIcon = sameAgain ? drinkIcon(sameAgain.drinkKey) : undefined;

  return (
    <View style={styles.captureBar} testID="session-capture-bar">
      <View style={styles.captureBarRow}>
        {usualDrinkKeys.map(drinkKey => {
          const serving = getQuickAddServing(session, drinkKey);
          const icon = drinkIcon(drinkKey);
          const iconSize = drinkIconSize(drinkKey, USUAL_ICON_SIZE);
          return (
            <PressableWithFeedback
              key={drinkKey}
              accessibilityLabel={addLabel(drinkKey, serving)}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() => addDrink(drinkKey, serving)}
              wrapperStyle={styles.captureUsualButtonWrapper}
              style={styles.captureUsualButton}
              testID={`add-drink-${drinkKey}`}>
              {!!icon && (
                <Icon
                  src={icon}
                  width={iconSize}
                  height={iconSize}
                  fill={theme.text}
                />
              )}
              <Text style={styles.captureUsualName} numberOfLines={1}>
                {translate(findDrinkNameTranslationKey(drinkKey))}
              </Text>
              <Text style={styles.captureUsualServing} numberOfLines={1}>
                {servingLabel(serving)}
              </Text>
            </PressableWithFeedback>
          );
        })}
        <PressableWithFeedback
          accessibilityLabel={translate('liveSessionScreen.allDrinksLabel')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => setIsAllDrinksVisible(true)}
          style={styles.captureAllButton}
          testID="session-all-drinks">
          <Icon
            src={KirokuIcons.Grid}
            width={ALL_ICON_SIZE}
            height={ALL_ICON_SIZE}
            fill={theme.text}
          />
          <Text style={styles.captureAllText} numberOfLines={1}>
            {translate('liveSessionScreen.allDrinks')}
          </Text>
        </PressableWithFeedback>
      </View>
      {/* A row of its own, so a second button (a round, in a shared session)
          can sit beside the big one without restacking the bar. */}
      <View style={styles.captureBarRow}>
        {!!sameAgain && (
          <PressableWithFeedback
            accessibilityLabel={addLabel(sameAgain.drinkKey, sameAgain.serving)}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => addDrink(sameAgain.drinkKey, sameAgain.serving)}
            wrapperStyle={styles.captureSameAgainButtonWrapper}
            style={styles.captureSameAgainButton}
            testID="session-same-again">
            <Icon
              src={KirokuIcons.Plus}
              width={SAME_AGAIN_PLUS_SIZE}
              height={SAME_AGAIN_PLUS_SIZE}
              fill={theme.textDark}
            />
            {!!sameAgainIcon && (
              <Icon
                src={sameAgainIcon}
                width={drinkIconSize(sameAgain.drinkKey, SAME_AGAIN_ICON_SIZE)}
                height={drinkIconSize(sameAgain.drinkKey, SAME_AGAIN_ICON_SIZE)}
                fill={theme.textDark}
              />
            )}
            <View style={styles.flex1}>
              <Text
                style={styles.captureSameAgainName}
                numberOfLines={1}
                testID="session-same-again-name">
                {translate(findDrinkNameTranslationKey(sameAgain.drinkKey))}
              </Text>
              <Text
                style={styles.captureSameAgainDetail}
                numberOfLines={1}
                testID="session-same-again-serving">
                {servingLabel(sameAgain.serving)}
              </Text>
              <Text style={styles.captureSameAgainDetail} numberOfLines={1}>
                {translate(
                  sameAgain.isRepeat
                    ? 'liveSessionScreen.sameAsLast'
                    : 'liveSessionScreen.yourUsual',
                )}
              </Text>
            </View>
          </PressableWithFeedback>
        )}
      </View>
      <AllDrinksSheet
        isVisible={isAllDrinksVisible}
        onClose={() => setIsAllDrinksVisible(false)}
        session={session}
        onAdd={addDrink}
      />
    </View>
  );
}

CaptureBar.displayName = 'CaptureBar';

export default CaptureBar;
export type {CaptureBarProps};
