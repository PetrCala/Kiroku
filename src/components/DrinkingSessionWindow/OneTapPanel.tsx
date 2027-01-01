import React from 'react';
import {View} from 'react-native';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useDrinkButtonsLayout from '@hooks/useDrinkButtonsLayout';
import useLocalize from '@hooks/useLocalize';
import useServingHistory from '@hooks/useServingHistory';
import useThemeStyles from '@hooks/useThemeStyles';
import useUsualDrinks from '@hooks/useUsualDrinks';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import {
  getQuickAddServing,
  getServingLabelParams,
  getServingOverrides,
} from '@libs/SessionCapture';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import DrinkButton from './DrinkButton';
import type {DrinkButtonShape} from './DrinkButton';
import getDrinkButtonDensity from './drinkButtonDensity';
import DrinkButtonsHeader from './DrinkButtonsHeader';
import {countDrinksByType} from './SessionSummaryRow';
import type {DrinkButtonsModeControls} from './useDrinkButtonsMode';
import useDrinkLogging from './useDrinkLogging';
import type {DrinkLoggingParams} from './useDrinkLogging';

const {KEYS} = CONST.DRINKS;

// The same for everybody and always, so that a hand learns where a drink is.
const TILE_LINES: ReadonlyArray<readonly DrinkKey[]> = [
  [KEYS.BEER, KEYS.WINE],
  [KEYS.SMALL_BEER, KEYS.STRONG_SHOT],
  [KEYS.COCKTAIL, KEYS.WEAK_SHOT],
];
const DRINK_KEYS: readonly DrinkKey[] = [...TILE_LINES.flat(), KEYS.OTHER];

type OneTapPanelProps = DrinkLoggingParams & {
  /** How many more units the session has room for (`useAvailableUnits`). A drink
   *  that isn't on the screen can take some up. */
  availableUnits: number;

  /** What a tap does besides adding a drink, which the screen keeps: a press of
   *  Undo counts as a tap too */
  modeControls: DrinkButtonsModeControls;

  /** Take the latest drink of a type away */
  onRemoveDrink: (drinkKey: DrinkKey) => void;
};

/**
 * Where drinks are logged with one-tap logging (docs/one-tap-logging.md): a
 * button for every drink type, and a tap on one logs that drink, now. There is
 * nothing to pick first and nothing to confirm.
 *
 * The size and strength are the ones the user last had the drink in. They show
 * only when they aren't the type's own, so that a tap never logs something the
 * screen doesn't say.
 *
 * "Take back" turns every plus into a minus for a while, and "Round", with
 * others in the session, makes the next tap a drink for everyone.
 */
function OneTapPanel({
  session,
  availableUnits,
  sharedSession,
  modeControls,
  onRemoveDrink,
  onDrinkAdded,
  onRoundAdded,
  onRoundRefused,
}: OneTapPanelProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const [layout] = useDrinkButtonsLayout();
  const drinksToUnits = useCurrentUserPreferences()?.drinks_to_units;
  const {latestElsewhere} = useServingHistory(session);
  const usualDrinks = useUsualDrinks();
  const {roundCount, canLogRounds, addDrink, addRound} = useDrinkLogging({
    session,
    sharedSession,
    onDrinkAdded,
    onRoundAdded,
    onRoundRefused,
  });

  const density = getDrinkButtonDensity(windowHeight);
  const {isTiny} = density;
  const {mode} = modeControls;
  const isMinus = mode === 'takeBack';
  const counts = countDrinksByType(session);

  const getAccessibilityLabel = (
    drinkKey: DrinkKey,
    name: string,
    servingLabel: string | undefined,
  ) => {
    const count = counts[drinkKey] ?? 0;
    if (isMinus) {
      return translate('oneTapLogging.removeDrink', {drinkKey, count});
    }
    const labels =
      mode === 'round'
        ? [
            translate('sharedSessionTable.roundButtonLabel', {
              drink: name,
              count: roundCount,
            }),
            count > 0 && translate('oneTapLogging.inSession', {count}),
          ]
        : [translate('oneTapLogging.addDrink', {drinkKey, count})];
    return [...labels, servingLabel].filter(Boolean).join(', ');
  };

  const renderButton = (drinkKey: DrinkKey, shape: DrinkButtonShape) => {
    const count = counts[drinkKey] ?? 0;
    const units = drinksToUnits?.[drinkKey];
    // The rule an add is held to (`DSUtils.modifySessionEntries`).
    const hasRoom = !!units && units <= availableUnits;
    const serving = getQuickAddServing(
      session,
      drinkKey,
      latestElsewhere[drinkKey],
      usualDrinks,
    );
    const isOwnServing =
      !!serving &&
      getServingOverrides(drinkKey, serving).volume_ml !== undefined;
    const servingLabel = isOwnServing
      ? translate('liveSessionScreen.serving', getServingLabelParams(serving))
      : undefined;
    const name = translate(
      shape === 'wide'
        ? 'morningRecap.question.somethingElse'
        : findDrinkNameTranslationKey(drinkKey),
    );

    const onPress = () => {
      if (!modeControls.canTapDrink()) {
        return;
      }
      if (isMinus) {
        onRemoveDrink(drinkKey);
        modeControls.keepMode();
        return;
      }
      if (mode === 'round') {
        modeControls.finishMode();
        addRound(drinkKey, serving);
        return;
      }
      addDrink(drinkKey, serving);
    };

    return (
      <DrinkButton
        key={drinkKey}
        drinkKey={drinkKey}
        name={name}
        servingLabel={servingLabel}
        count={count}
        accessibilityLabel={getAccessibilityLabel(drinkKey, name, servingLabel)}
        shape={shape}
        density={density}
        isMinus={isMinus}
        isDisabled={isMinus ? count === 0 : !hasRoom}
        onPress={onPress}
      />
    );
  };

  return (
    <View
      style={[styles.drinkButtonsPanel, isTiny && styles.drinkButtonsPanelTiny]}
      testID="session-one-tap-panel">
      <DrinkButtonsHeader
        mode={mode}
        roundCount={canLogRounds ? roundCount : undefined}
        isTiny={isTiny}
        onModeChange={modeControls.changeMode}
      />
      {layout === CONST.SESSION.DRINK_BUTTONS_LAYOUTS.TILES ? (
        <>
          <View
            style={[
              styles.drinkButtonTiles,
              isTiny && styles.drinkButtonTilesTiny,
            ]}
            testID="session-one-tap-tiles">
            {TILE_LINES.map(line => (
              <View
                key={line.join()}
                style={[
                  styles.drinkButtonTilesLine,
                  isTiny && styles.drinkButtonTilesLineTiny,
                ]}>
                {line.map(drinkKey => renderButton(drinkKey, 'tile'))}
              </View>
            ))}
          </View>
          {renderButton(KEYS.OTHER, 'wide')}
        </>
      ) : (
        <View
          style={[styles.drinkButtonRows, isTiny && styles.drinkButtonRowsTiny]}
          testID="session-one-tap-rows">
          {DRINK_KEYS.map(drinkKey => renderButton(drinkKey, 'row'))}
        </View>
      )}
    </View>
  );
}

OneTapPanel.displayName = 'OneTapPanel';

export default OneTapPanel;
export type {OneTapPanelProps};
