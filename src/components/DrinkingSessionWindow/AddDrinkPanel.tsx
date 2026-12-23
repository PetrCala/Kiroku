import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useAddDrinks from '@hooks/useAddDrinks';
import useAddRound from '@hooks/useAddRound';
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
import {getRoundTargets} from '@libs/SharedSessionRights';
import {hasRoomForDrink} from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, SharedSession} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import DrinkWheel from './DrinkWheel';
import RoundButton from './RoundButton';
import ServingStepper from './ServingStepper';
import {countDrinksByType} from './SessionSummaryRow';

const ADD_ICON_SIZE = 20;
/** A round needs someone besides the user: alone, it would only be Add again. */
const MIN_ROUND_PEOPLE = 2;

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

  /**
   * The whole shared session, when the session is shared and this device
   * holds it: with someone else in it, rounds can be logged too.
   */
  sharedSession?: SharedSession;

  /** Called with the round a tap just logged, and how many drinks it was */
  onRoundAdded?: (added: {
    id: string;
    entryIds: SessionEntryId[];
    drinkKey: DrinkKey;
    count: number;
  }) => void;

  /** Called when a round would go over the user's own limit, so none was
   *  logged */
  onRoundRefused?: () => void;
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
 * - In a live shared session with someone else in it, a round logs the same
 *   drink for everyone. Alone, or in a solo session, the panel has none of
 *   that and looks as it always has.
 */
function AddDrinkPanel({
  session,
  onDrinkAdded,
  sharedSession,
  onRoundAdded,
  onRoundRefused,
}: AddDrinkPanelProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const addDrinks = useAddDrinks(session);
  const addRound = useAddRound(session);
  const drinkKeys = useRankedDrinkKeys(session);
  // The drink the user turned the wheel to. Until they do, the wheel follows
  // the session's latest drink, which a watch or the lock screen can add.
  const [pickedKey, setPickedKey] = useState<DrinkKey | null>(null);
  const [pickedServings, setPickedServings] = useState<
    Partial<Record<DrinkKey, PickedServing>>
  >({});

  const targetIDs = session.ongoing ? getRoundTargets(sharedSession) : [];
  const canLogRounds = targetIDs.length >= MIN_ROUND_PEOPLE;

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

  const addRoundOfDrinks = () => {
    const added = addRound(
      selectedKey,
      getServingOverrides(selectedKey, serving),
    );
    setPickedKey(selectedKey);
    if (added) {
      onRoundAdded?.({
        id: added.roundId,
        entryIds: added.entryIds,
        drinkKey: selectedKey,
        count: targetIDs.length,
      });
    } else if (!hasRoomForDrink(session, selectedKey, 1)) {
      onRoundRefused?.();
    }
  };

  const servingLabel = servingParams
    ? translate('liveSessionScreen.serving', servingParams)
    : '';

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
      <View style={styles.addDrinkRow}>
        <PressableWithFeedback
          accessibilityLabel={translate(
            'liveSessionScreen.addDrinkWithServing',
            {
              drink: drinkName,
              serving: servingLabel,
            },
          )}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={addDrink}
          wrapperStyle={styles.flex1}
          style={[
            styles.addDrinkButton,
            canLogRounds && styles.addDrinkButtonBesideRound,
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
        {!!canLogRounds && (
          <RoundButton
            count={targetIDs.length}
            drinkLabel={`${drinkName}, ${servingLabel}`}
            onPress={addRoundOfDrinks}
          />
        )}
      </View>
    </View>
  );
}

AddDrinkPanel.displayName = 'AddDrinkPanel';

export default AddDrinkPanel;
export type {AddDrinkPanelProps};
