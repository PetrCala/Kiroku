import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useAddDrinks from '@hooks/useAddDrinks';
import useLocalize from '@hooks/useLocalize';
import useRankedDrinkKeys from '@hooks/useRankedDrinkKeys';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import {
  getLatestEntry,
  getNextServingStep,
  getQuickAddServing,
  getServingLabelParams,
  getServingOverrides,
  getStartingDrinkKey,
  stepServing,
} from '@libs/SessionCapture';
import type {ServingDimension, StepDirection} from '@libs/SessionCapture';
import type {DrinkServing} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import DrinkWheel from './DrinkWheel';
import ServingStepper from './ServingStepper';
import {countDrinksByType} from './SessionSummaryRow';

const ADD_ICON_SIZE = 20;

/**
 * A serving the steppers were moved to, and the latest drink of its type at
 * the time. Once another drink of the type is logged, or that one is removed,
 * the serving on screen goes back to following the session.
 */
type PickedServing = {
  serving: DrinkServing;
  latestEntryId: SessionEntryId | undefined;
};

type AddDrinkPanelProps = {
  /** The session drinks are logged into */
  session: DrinkingSession;

  /** Called with the drink a tap just logged */
  onDrinkAdded?: (added: {entryId: SessionEntryId; drinkKey: DrinkKey}) => void;
};

/**
 * Where drinks are logged on the session screen: a wheel that picks the drink,
 * two steppers for its size and strength, and one button that logs it.
 *
 * - The wheel starts on the session's latest drink, so the commonest add, the
 *   same drink again, is one tap on the button. It stays where the user turns
 *   it, also after an add.
 * - Each drink type remembers its serving for the session: the one last had of
 *   it, or the one the steppers were last moved to.
 * - The button always logs one drink, now. A drink from earlier is moved to
 *   its time from its own sheet, after the tap, never before it.
 */
function AddDrinkPanel({session, onDrinkAdded}: AddDrinkPanelProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const addDrinks = useAddDrinks(session);
  const drinkKeys = useRankedDrinkKeys(session);
  // The drink the user turned the wheel to. Until they do, the wheel follows
  // the session's latest drink, which a watch or the lock screen can add.
  const [pickedKey, setPickedKey] = useState<DrinkKey | null>(null);
  const [pickedServings, setPickedServings] = useState<
    Partial<Record<DrinkKey, PickedServing>>
  >({});

  const selectedKey = pickedKey ?? getStartingDrinkKey(session, drinkKeys);
  if (!selectedKey) {
    return null;
  }

  const latestEntryId = getLatestEntry(session, selectedKey)?.id;
  const picked = pickedServings[selectedKey];
  const serving =
    picked && picked.latestEntryId === latestEntryId
      ? picked.serving
      : getQuickAddServing(session, selectedKey);
  const drinkName = translate(findDrinkNameTranslationKey(selectedKey));
  const servingParams = serving ? getServingLabelParams(serving) : undefined;

  const stepHandler = (
    dimension: ServingDimension,
    direction: StepDirection,
  ) => {
    if (
      !serving ||
      getNextServingStep(selectedKey, serving, dimension, direction) ===
        undefined
    ) {
      return undefined;
    }
    return () =>
      setPickedServings(current => ({
        ...current,
        [selectedKey]: {
          serving: stepServing(selectedKey, serving, dimension, direction),
          latestEntryId,
        },
      }));
  };

  const addDrink = () => {
    const added = addDrinks(
      selectedKey,
      1,
      getServingOverrides(selectedKey, serving),
    );
    // The wheel stays put after an add, whatever the session's latest drink
    // turns out to be (one stamped later can come in from another device).
    setPickedKey(selectedKey);
    if (added?.entryId) {
      onDrinkAdded?.({entryId: added.entryId, drinkKey: selectedKey});
    }
  };

  return (
    <View style={styles.addDrinkPanel} testID="session-add-drink-panel">
      <DrinkWheel
        drinkKeys={drinkKeys}
        selectedKey={selectedKey}
        onSelect={setPickedKey}
        counts={countDrinksByType(session)}
      />
      {!!servingParams && (
        <View style={styles.servingSteppers}>
          <ServingStepper
            label={translate('liveSessionScreen.sizeLabel')}
            value={translate('liveSessionScreen.servingVolume', servingParams)}
            decreaseLabel={translate('liveSessionScreen.smallerSize')}
            increaseLabel={translate('liveSessionScreen.largerSize')}
            onDecrease={stepHandler('ml', -1)}
            onIncrease={stepHandler('ml', 1)}
            testID="serving-size"
          />
          <ServingStepper
            label={translate('liveSessionScreen.strengthLabel')}
            value={translate(
              'liveSessionScreen.servingStrength',
              servingParams,
            )}
            decreaseLabel={translate('liveSessionScreen.weakerStrength')}
            increaseLabel={translate('liveSessionScreen.strongerStrength')}
            onDecrease={stepHandler('abv', -1)}
            onIncrease={stepHandler('abv', 1)}
            testID="serving-strength"
          />
        </View>
      )}
      <PressableWithFeedback
        accessibilityLabel={translate('liveSessionScreen.addDrinkWithServing', {
          drink: drinkName,
          serving: servingParams
            ? translate('liveSessionScreen.serving', servingParams)
            : '',
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={addDrink}
        style={styles.addDrinkButton}
        testID="session-add-drink">
        <Icon
          src={KirokuIcons.Plus}
          width={ADD_ICON_SIZE}
          height={ADD_ICON_SIZE}
          fill={theme.textDark}
        />
        <Text
          style={styles.addDrinkButtonText}
          numberOfLines={1}
          testID="session-add-drink-text">
          {translate('liveSessionScreen.addDrinkNamed', {
            drink: drinkName.toLowerCase(),
          })}
        </Text>
      </PressableWithFeedback>
    </View>
  );
}

AddDrinkPanel.displayName = 'AddDrinkPanel';

export default AddDrinkPanel;
export type {AddDrinkPanelProps};
