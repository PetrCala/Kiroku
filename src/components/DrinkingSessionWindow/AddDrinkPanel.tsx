import React, {useState} from 'react';
import {View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useRankedDrinkKeys from '@hooks/useRankedDrinkKeys';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import {getServingLabelParams, getStartingDrinkKey} from '@libs/SessionCapture';
import type {ServingDimension} from '@libs/SessionCapture';
import {getServingValueFormat, isTypedTextOutOfRange} from '@libs/ServingInput';
import variables from '@styles/variables';
import {setServingDetailsExpanded} from '@userActions/ServingDetails';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkKey} from '@src/types/onyx';
import DrinkWheel from './DrinkWheel';
import RoundButton from './RoundButton';
import ServingDetailsBar from './ServingDetailsBar';
import ServingPad from './ServingPad';
import ServingStepper from './ServingStepper';
import {countDrinksByType} from './SessionSummaryRow';
import useDrinkLogging from './useDrinkLogging';
import type {DrinkLoggingParams} from './useDrinkLogging';
import useServingInput from './useServingInput';

const ADD_ICON_SIZE = 20;

type AddDrinkPanelProps = DrinkLoggingParams & {
  /**
   * Whether the panel is in front of the user: its tab shows and nothing has
   * been opened over the screen. The number pad closes when it no longer is.
   */
  isActive?: boolean;
};

/**
 * Where drinks are logged on the session screen: a wheel that picks the drink,
 * a bar with its size and strength, and one button that logs it.
 *
 * - The wheel starts on the session's latest drink, so the commonest add, the
 *   same drink again, is one tap on the button. It stays where the user turns
 *   it, also after an add.
 * - Each drink type starts from the serving last had of it, tonight or on an
 *   earlier night, and before the first one from the user's usual serving. It
 *   keeps the one it is set to here.
 * - The bar says the serving that gets logged. It opens to a stepper each for
 *   the size and the strength, and the next session starts with it the way it
 *   was left (`ServingDetailsBar`).
 * - The steppers go through common servings. Anything else is typed on the
 *   number pad that tapping a value opens over the wheel (`ServingPad`). The
 *   button logs what is on screen, also while the pad is open.
 * - The button always logs one drink, now. A drink from earlier is moved to
 *   its time from its own sheet, after the tap, never before it.
 * - In a live shared session with someone else in it, a round logs the same
 *   drink for everyone. So it does in a session joined with others', for those
 *   who are still out. Alone, or in a solo session, the panel has none of that
 *   and looks as it always has.
 */
function AddDrinkPanel({
  session,
  isActive = true,
  onDrinkAdded,
  sharedSession,
  onRoundAdded,
  onRoundRefused,
}: AddDrinkPanelProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {roundCount, canLogRounds, addDrink, addRound} = useDrinkLogging({
    session,
    sharedSession,
    onDrinkAdded,
    onRoundAdded,
    onRoundRefused,
  });
  const drinkKeys = useRankedDrinkKeys(session);
  // The drink the user turned the wheel to. Until they do, the wheel follows
  // the session's latest drink, which a watch or the lock screen can add.
  const [pickedKey, setPickedKey] = useState<DrinkKey | null>(null);

  // Closed until the user opens it, and then the way they last left it.
  const [isServingExpanded = false] = useOnyx(
    ONYXKEYS.IS_SERVING_DETAILS_EXPANDED,
  );

  // The panel is the last thing in its tab, so where it ends is how high the
  // tab is. The number pad needs that to stay inside.
  const [tabHeight, setTabHeight] = useState<number>();

  const wheelKey = pickedKey ?? getStartingDrinkKey(session, drinkKeys);
  const servingInput = useServingInput(
    session,
    wheelKey,
    isActive && isServingExpanded,
  );
  // The wheel stays on the drink a serving is being typed for, and goes back
  // to following the session with the pad, unless that logged a drink.
  const selectedKey = servingInput?.pad?.drinkKey ?? wheelKey;
  if (!selectedKey) {
    return null;
  }

  const serving = servingInput?.serving;
  const pad = servingInput?.pad;
  // While what is typed is no value, there is nothing to log it at.
  const isAddDisabled = !!servingInput?.isUnfinished;
  const drinkName = translate(findDrinkNameTranslationKey(selectedKey));
  const servingParams = serving ? getServingLabelParams(serving) : undefined;

  const turnWheel = (drinkKey: DrinkKey) => {
    if (drinkKey !== selectedKey) {
      servingInput?.closePad();
    }
    setPickedKey(drinkKey);
  };

  const getStepperProps = (dimension: ServingDimension) => ({
    typing:
      servingInput && pad?.dimension === dimension
        ? {
            text: pad.text,
            isUnfinished: servingInput.isUnfinished,
            format: getServingValueFormat(dimension, translate),
          }
        : undefined,
    onDecrease: servingInput?.getStepHandler(dimension, -1),
    onIncrease: servingInput?.getStepHandler(dimension, 1),
    onValuePress: () => servingInput?.togglePad(dimension),
    isNarrow: windowWidth < variables.servingStepperFullWidthBreakpoint,
  });

  // The wheel stays put after an add, whatever the session's latest drink turns
  // out to be (one stamped later can come in from another device).
  const addSelectedDrink = () => {
    addDrink(selectedKey, serving);
    setPickedKey(selectedKey);
    servingInput?.closePad();
  };

  const addRoundOfDrinks = () => {
    addRound(selectedKey, serving);
    setPickedKey(selectedKey);
    servingInput?.closePad();
  };

  const servingLabel = servingParams
    ? translate('liveSessionScreen.serving', servingParams)
    : '';

  const sizeLabel = translate('liveSessionScreen.sizeLabel');
  const strengthLabel = translate('liveSessionScreen.strengthLabel');
  const sizeValue = servingParams
    ? translate('liveSessionScreen.servingVolume', servingParams)
    : '';
  const strengthValue = servingParams
    ? translate('liveSessionScreen.servingStrength', servingParams)
    : '';

  return (
    <>
      <View
        style={styles.addDrinkPanel}
        onLayout={({nativeEvent: {layout}}: LayoutChangeEvent) =>
          setTabHeight(layout.y + layout.height)
        }
        testID="session-add-drink-panel">
        <DrinkWheel
          drinkKeys={drinkKeys}
          selectedKey={selectedKey}
          onSelect={turnWheel}
          counts={countDrinksByType(session)}
        />
        {!!servingParams && (
          <ServingDetailsBar
            serving={servingLabel}
            isExpanded={isServingExpanded}
            onToggle={() => setServingDetailsExpanded(!isServingExpanded)}>
            <ServingStepper
              key={`size-${selectedKey}`}
              label={sizeLabel}
              value={sizeValue}
              number={servingParams.ml}
              valueLabel={translate('liveSessionScreen.servingFieldLabel', {
                label: sizeLabel,
                value: sizeValue,
              })}
              decreaseLabel={translate('liveSessionScreen.smallerSize')}
              increaseLabel={translate('liveSessionScreen.largerSize')}
              // eslint-disable-next-line react/jsx-props-no-spreading -- the same for both steppers
              {...getStepperProps('ml')}
              testID="serving-size"
            />
            <ServingStepper
              key={`strength-${selectedKey}`}
              label={strengthLabel}
              value={strengthValue}
              number={servingParams.abv}
              valueLabel={translate('liveSessionScreen.servingFieldLabel', {
                label: strengthLabel,
                value: strengthValue,
              })}
              decreaseLabel={translate('liveSessionScreen.weakerStrength')}
              increaseLabel={translate('liveSessionScreen.strongerStrength')}
              // eslint-disable-next-line react/jsx-props-no-spreading -- the same for both steppers
              {...getStepperProps('abv')}
              testID="serving-strength"
            />
          </ServingDetailsBar>
        )}
        <View style={styles.addDrinkRow}>
          {!!canLogRounds && (
            <RoundButton
              count={roundCount}
              drinkLabel={`${drinkName}, ${servingLabel}`}
              isDisabled={isAddDisabled}
              onPress={addRoundOfDrinks}
            />
          )}
          <PressableWithFeedback
            accessibilityLabel={translate(
              'liveSessionScreen.addDrinkWithServing',
              {
                drink: drinkName,
                serving: servingLabel,
              },
            )}
            accessibilityRole={CONST.ROLE.BUTTON}
            disabled={isAddDisabled}
            onPress={addSelectedDrink}
            wrapperStyle={styles.flex1}
            style={[
              styles.addDrinkButton,
              canLogRounds && styles.addDrinkButtonBesideRound,
              isAddDisabled && styles.addDrinkButtonDisabled,
            ]}
            testID="session-add-drink">
            <Icon
              src={KirokuIcons.Plus}
              width={ADD_ICON_SIZE}
              height={ADD_ICON_SIZE}
              fill={theme.textDark}
            />
            <Text
              style={styles.addDrinkButtonText}
              numberOfLines={canLogRounds ? 2 : 1}
              testID="session-add-drink-text">
              {translate('liveSessionScreen.addDrinkNamed', {
                drink: drinkName.toLowerCase(),
              })}
            </Text>
          </PressableWithFeedback>
        </View>
      </View>
      {/* Beside the panel and not in it, so that all of it is inside the tab
          that holds both: it reaches over the drinks above the panel, and
          Android gives no touches to what is outside of its parent. */}
      {!!servingInput && !!pad && (
        <ServingPad
          tabHeight={tabHeight}
          drinkKey={selectedKey}
          dimension={pad.dimension}
          isOutOfRange={isTypedTextOutOfRange(pad)}
          decimalMark={getServingValueFormat('abv', translate).decimalMark}
          typedBefore={servingInput.typedBefore}
          onKey={servingInput.pressKey}
          onPickValue={servingInput.setValue}
          onDone={servingInput.closePad}
        />
      )}
    </>
  );
}

AddDrinkPanel.displayName = 'AddDrinkPanel';

export default AddDrinkPanel;
export type {AddDrinkPanelProps};
