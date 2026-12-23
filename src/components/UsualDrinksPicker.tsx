import React, {useRef, useState} from 'react';
import type {ComponentRef, Dispatch, ReactNode, SetStateAction} from 'react';
import {StyleSheet, View} from 'react-native';
import type {LayoutChangeEvent, StyleProp, ViewStyle} from 'react-native';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import {
  getNextServingStep,
  getServingLabelParams,
  stepServing,
} from '@libs/SessionCapture';
import type {ServingDimension, StepDirection} from '@libs/SessionCapture';
import type {DrinkServing} from '@libs/SessionEntries';
import {PICKER_DRINK_ORDER, togglePickedDrink} from '@libs/UsualDrinks';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import DrinkTypeIcon from './DrinkTypeIcon';
import ServingStepper from './DrinkingSessionWindow/ServingStepper';
import Icon from './Icon';
import * as KirokuIcons from './Icon/KirokuIcons';
import {PressableWithFeedback} from './Pressable';
import ScrollView from './ScrollView';
import Text from './Text';

/** The space left under an opened row when it is scrolled into view. */
const OPEN_ROW_MARGIN = 12;

type UsualDrinkRowProps = {
  drinkKey: DrinkKey;

  isPicked: boolean;

  /** The drink's usual serving. Left out where servings aren't used. */
  serving?: DrinkServing;

  /** Whether the steppers that change the serving show */
  isOpen: boolean;

  onToggle: () => void;

  onToggleServing: () => void;

  onStep: (dimension: ServingDimension, direction: StepDirection) => void;

  onLayout: (event: LayoutChangeEvent) => void;
};

function UsualDrinkRow({
  drinkKey,
  isPicked,
  serving,
  isOpen,
  onToggle,
  onToggleServing,
  onStep,
  onLayout,
}: UsualDrinkRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const [isHovered, setIsHovered] = useState(false);
  const drinkName = translate(findDrinkNameTranslationKey(drinkKey));
  const servingParams =
    isPicked && serving ? getServingLabelParams(serving) : undefined;

  const stepHandler = (
    dimension: ServingDimension,
    direction: StepDirection,
  ) =>
    serving &&
    getNextServingStep(drinkKey, serving, dimension, direction) !== undefined
      ? () => onStep(dimension, direction)
      : undefined;

  // Several rows can be open at once, and to a screen reader their buttons would
  // otherwise all sound the same.
  const nameStep = (action: string) => `${action}: ${drinkName}`;

  return (
    <View
      style={[styles.drinkCard, isHovered && styles.drinkCardHovered]}
      onLayout={onLayout}
      testID={`usual-drink-card-${drinkKey}`}>
      <View style={styles.drinkCardRow}>
        {/* The checkbox lies under the whole row and the serving on top of it.
            Inside the checkbox, the serving would be out of a screen reader's
            reach. */}
        <PressableWithFeedback
          accessibilityLabel={drinkName}
          role={CONST.ROLE.CHECKBOX}
          aria-checked={isPicked}
          onPress={onToggle}
          onKeyDown={event => {
            if (event?.code !== 'Space') {
              return;
            }
            // Space scrolls the page otherwise.
            event.preventDefault();
            onToggle();
          }}
          onHoverIn={() => setIsHovered(true)}
          onHoverOut={() => setIsHovered(false)}
          wrapperStyle={StyleSheet.absoluteFill}
          style={StyleSheet.absoluteFill}
          testID={`usual-drink-${drinkKey}`}
        />
        <View pointerEvents="none" aria-hidden>
          <DrinkTypeIcon drinkKey={drinkKey} />
        </View>
        <View
          pointerEvents="box-none"
          style={[
            styles.drinkCardLabel,
            !!servingParams && styles.drinkCardLabelWithButton,
          ]}>
          <View pointerEvents="none" aria-hidden>
            <Text style={styles.drinkCardName} numberOfLines={1}>
              {drinkName}
            </Text>
          </View>
          {!!servingParams && (
            <PressableWithFeedback
              accessibilityLabel={translate('usualDrinks.changeServing', {
                drink: drinkName,
                serving: translate('liveSessionScreen.serving', servingParams),
              })}
              role={CONST.ROLE.BUTTON}
              aria-expanded={isOpen}
              onPress={onToggleServing}
              style={styles.drinkCardServingButton}
              testID={`usual-drink-serving-${drinkKey}`}>
              <Text style={styles.drinkCardServing} numberOfLines={1}>
                {translate('usualDrinks.serving', servingParams)}
              </Text>
              <Icon
                src={KirokuIcons.DownArrow}
                width={variables.drinkCardChevronSize}
                height={variables.drinkCardChevronSize}
                fill={theme.textSupporting}
                additionalStyles={isOpen ? styles.flipUpsideDown : undefined}
              />
            </PressableWithFeedback>
          )}
        </View>
        <View
          pointerEvents="none"
          aria-hidden
          style={[
            styles.drinkCardCheck,
            isPicked && styles.drinkCardCheckPicked,
          ]}>
          {!!isPicked && (
            <Icon
              src={KirokuIcons.Checkmark}
              width={variables.drinkCardCheckIconSize}
              height={variables.drinkCardCheckIconSize}
              fill={theme.textOnBrand}
            />
          )}
        </View>
      </View>
      {!!isOpen && !!servingParams && (
        <View style={styles.drinkCardSteppers}>
          <ServingStepper
            label={translate('liveSessionScreen.sizeLabel')}
            value={translate('liveSessionScreen.servingVolume', servingParams)}
            decreaseLabel={nameStep(translate('liveSessionScreen.smallerSize'))}
            increaseLabel={nameStep(translate('liveSessionScreen.largerSize'))}
            onDecrease={stepHandler('ml', -1)}
            onIncrease={stepHandler('ml', 1)}
            isNarrow
            style={styles.drinkCardStepper}
            testID="usual-drink-size"
          />
          <ServingStepper
            label={translate('liveSessionScreen.strengthLabel')}
            value={translate(
              'liveSessionScreen.servingStrength',
              servingParams,
            )}
            decreaseLabel={nameStep(
              translate('liveSessionScreen.weakerStrength'),
            )}
            increaseLabel={nameStep(
              translate('liveSessionScreen.strongerStrength'),
            )}
            onDecrease={stepHandler('abv', -1)}
            onIncrease={stepHandler('abv', 1)}
            isNarrow
            style={styles.drinkCardStepper}
            testID="usual-drink-strength"
          />
        </View>
      )}
    </View>
  );
}

type UsualDrinksPickerProps = {
  pick: UsualDrinksPick;

  /** Takes an update of the pick, like a state setter */
  onChange: Dispatch<SetStateAction<UsualDrinksPick>>;

  /** What stands above the drinks and scrolls with them */
  children: ReactNode;

  contentContainerStyle?: StyleProp<ViewStyle>;
};

/**
 * Picks what somebody usually drinks: a row per drink type, tapped in the
 * order of the drinks, most usual first. The onboarding step and the settings
 * screen share it.
 *
 * A picked row shows its serving, which opens the session screen's steppers.
 * Each row opens and closes on its own: closing another one above would move
 * the tapped row away from the thumb. An opened row grows downwards, and the
 * list scrolls to it when it ends up below the screen.
 */
function UsualDrinksPicker({
  pick,
  onChange,
  children,
  contentContainerStyle,
}: UsualDrinksPickerProps) {
  const styles = useThemeStyles();
  // A serving is only ever logged by the session screen that has servings.
  const hasServings = useFeatureFlag('SESSIONS_V2_SCHEMA');
  const [openKeys, setOpenKeys] = useState<readonly DrinkKey[]>([]);
  // The row a tap has just opened, until it has its new height. The open rows
  // under it lay out again too, and those mustn't scroll the list.
  const openingKey = useRef<DrinkKey | null>(null);
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollOffset = useRef(0);
  const viewportHeight = useRef(0);
  const listTop = useRef(0);

  const closeServing = (drinkKey: DrinkKey) => {
    openingKey.current = null;
    setOpenKeys(current => current.filter(key => key !== drinkKey));
  };

  const toggleServing = (drinkKey: DrinkKey) => {
    if (openKeys.includes(drinkKey)) {
      closeServing(drinkKey);
      return;
    }
    openingKey.current = drinkKey;
    setOpenKeys(current => [...current, drinkKey]);
  };

  const toggleDrink = (drinkKey: DrinkKey) => {
    onChange(current => togglePickedDrink(current, drinkKey));
    closeServing(drinkKey);
  };

  const step = (
    drinkKey: DrinkKey,
    dimension: ServingDimension,
    direction: StepDirection,
  ) => {
    onChange(current => ({
      ...current,
      servings: {
        ...current.servings,
        [drinkKey]: stepServing(
          drinkKey,
          current.servings[drinkKey],
          dimension,
          direction,
        ),
      },
    }));
  };

  const showOpenedRow = (drinkKey: DrinkKey, event: LayoutChangeEvent) => {
    if (drinkKey !== openingKey.current) {
      return;
    }
    openingKey.current = null;
    const {y, height} = event.nativeEvent.layout;
    const hidden =
      listTop.current +
      y +
      height +
      OPEN_ROW_MARGIN -
      (scrollOffset.current + viewportHeight.current);
    if (hidden > 0) {
      scrollViewRef.current?.scrollTo({y: scrollOffset.current + hidden});
    }
  };

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.flex1}
      contentContainerStyle={[styles.drinkCardColumn, contentContainerStyle]}
      onLayout={event => {
        viewportHeight.current = event.nativeEvent.layout.height;
      }}
      onScroll={event => {
        scrollOffset.current = event.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}>
      {children}
      <View
        style={styles.drinkCardList}
        onLayout={event => {
          listTop.current = event.nativeEvent.layout.y;
        }}>
        {PICKER_DRINK_ORDER.map(drinkKey => (
          <UsualDrinkRow
            key={drinkKey}
            drinkKey={drinkKey}
            isPicked={pick.order.includes(drinkKey)}
            serving={hasServings ? pick.servings[drinkKey] : undefined}
            isOpen={openKeys.includes(drinkKey)}
            onToggle={() => toggleDrink(drinkKey)}
            onToggleServing={() => toggleServing(drinkKey)}
            onStep={(dimension, direction) =>
              step(drinkKey, dimension, direction)
            }
            onLayout={event => showOpenedRow(drinkKey, event)}
          />
        ))}
      </View>
    </ScrollView>
  );
}

UsualDrinksPicker.displayName = 'UsualDrinksPicker';

export default UsualDrinksPicker;
export type {UsualDrinksPickerProps};
