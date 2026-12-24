import React, {useEffect, useRef} from 'react';
import {View} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useAndroidBackButtonHandler from '@hooks/useAndroidBackButtonHandler';
import useLocalize from '@hooks/useLocalize';
import useServingPadKeyboard from '@hooks/useServingPadKeyboard';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {getServingLabelParams} from '@libs/SessionCapture';
import type {ServingDimension} from '@libs/SessionCapture';
import {DECIMAL_KEY, DELETE_KEY} from '@libs/ServingInput';
import type {ServingPadKey} from '@libs/ServingInput';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';

const DRINK_ICON_SIZE = 20;
const DELETE_ICON_SIZE = 24;
/** Half the gap between two keys, so a tap between them hits one. */
const KEY_HIT_SLOP = 3;
const RISE_DISTANCE = 12;
const RISE_MS = 160;

const KEY_ROWS: ServingPadKey[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [DECIMAL_KEY, '0', DELETE_KEY],
];

const KEY_GAPS_HEIGHT = (KEY_ROWS.length - 1) * variables.servingPadKeyGap;
/** The pad without its keys and without the row of values typed before. */
const FRAME_HEIGHT =
  2 * (variables.servingPadBorder + variables.servingPadPadding) +
  variables.servingPadHeaderHeight +
  variables.servingPadGap;
const TYPED_BEFORE_HEIGHT =
  variables.servingPadChipHeight + variables.servingPadGap;

type ServingPadLayout = {
  hasRoomForTypedBefore: boolean;
  keyHeight: number;
};

/**
 * What of the pad fits into a height. "Typed before" is the first to go, and
 * then the keys get lower, as far as a finger can take.
 */
function fitServingPad(room: number): ServingPadLayout {
  const keysRoom = room - FRAME_HEIGHT - KEY_GAPS_HEIGHT;
  const fullKeysHeight = KEY_ROWS.length * variables.touchTargetSize;
  return {
    hasRoomForTypedBefore: keysRoom >= fullKeysHeight + TYPED_BEFORE_HEIGHT,
    keyHeight: Math.max(
      variables.servingPadKeyMinHeight,
      Math.min(
        variables.touchTargetSize,
        Math.floor(keysRoom / KEY_ROWS.length),
      ),
    ),
  };
}

/**
 * What of the pad fits under the top of the tab it floats in. That is as far
 * as it may reach: the session's tabs are above it, and Android gives no
 * touches to a part that is outside.
 *
 * @param tabHeight The height of the tab; `undefined` until it is measured
 */
function getServingPadLayout(tabHeight: number | undefined): ServingPadLayout {
  return tabHeight === undefined
    ? {hasRoomForTypedBefore: true, keyHeight: variables.touchTargetSize}
    : fitServingPad(tabHeight - variables.servingPadBottom);
}

type ServingPadProps = {
  /** The height of the tab the pad floats in, once it is known */
  tabHeight?: number;

  /** What of the pad to show where it has a place of its own under the
   *  steppers and doesn't float: in a drink's sheet */
  inFlowLayout?: ServingPadLayout;

  /** The drink type the value is for */
  drinkKey: DrinkKey;

  /** Which of the serving's two values is typed */
  dimension: ServingDimension;

  /** Whether what is typed is past a limit; the header then says the range */
  isOutOfRange: boolean;

  /** The mark the decimal key shows, as the language writes it */
  decimalMark: string;

  /** Values to offer as "Typed before", newest first */
  typedBefore: number[];

  /** Whether the row of those values keeps its place, blank, while there are
   *  none. Otherwise the pad is lower without them. */
  shouldReserveTypedBefore?: boolean;

  /** Called with every key pressed */
  onKey: (key: ServingPadKey) => void;

  /** Called with a value picked from "Typed before" */
  onPickValue: (value: number) => void;

  /** Called when the pad is done with */
  onDone: () => void;
};

type ServingPadKeyButtonProps = {
  padKey: ServingPadKey;
  decimalMark: string;
  height: number;
  isDisabled: boolean;
  onPress: () => void;
};

function ServingPadKeyButton({
  padKey,
  decimalMark,
  height,
  isDisabled,
  onPress,
}: ServingPadKeyButtonProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();

  let accessibilityLabel: string = padKey;
  if (padKey === DELETE_KEY) {
    accessibilityLabel = translate('common.delete');
  } else if (padKey === DECIMAL_KEY) {
    accessibilityLabel = translate('liveSessionScreen.decimalPoint');
  }

  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={CONST.ROLE.BUTTON}
      disabled={isDisabled}
      onPress={onPress}
      hitSlop={KEY_HIT_SLOP}
      wrapperStyle={styles.flex1}
      style={[
        styles.servingPadKey,
        StyleUtils.getHeight(height),
        isDisabled && styles.servingPadKeyDisabled,
      ]}
      pressStyle={styles.servingPadPressed}
      testID={`serving-pad-key-${padKey}`}>
      {padKey === DELETE_KEY ? (
        <Icon
          src={KirokuIcons.Backspace}
          width={DELETE_ICON_SIZE}
          height={DELETE_ICON_SIZE}
          fill={theme.text}
        />
      ) : (
        <Text style={styles.servingPadKeyText}>
          {padKey === DECIMAL_KEY ? decimalMark : padKey}
        </Text>
      )}
    </PressableWithFeedback>
  );
}

/**
 * The number pad a stepper's value opens (docs/serving-input.md). It covers
 * the wheel and leaves the steppers and the add button in reach: every key
 * applies at once, so the drink can be logged straight from here. In a logged
 * drink's sheet there is nothing to cover, and it takes its place between the
 * steppers and the sheet's buttons.
 *
 * It is mounted only while it is open. That is what puts its back handler
 * ahead of the screen's own, which was there first: on Android back closes the
 * pad, and the next one leaves the screen. In a sheet back goes to the modal,
 * and the sheet closes the pad itself.
 */
function ServingPad({
  tabHeight,
  inFlowLayout,
  drinkKey,
  dimension,
  isOutOfRange,
  decimalMark,
  typedBefore,
  shouldReserveTypedBefore = false,
  onKey,
  onPickValue,
  onDone,
}: ServingPadProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();

  useAndroidBackButtonHandler(() => {
    onDone();
    return true;
  });
  const padRef = useRef<View>(null);
  useServingPadKeyboard({padRef, onKey, onDone});

  const risen = useSharedValue(0);
  useEffect(() => {
    risen.set(
      withTiming(1, {duration: RISE_MS, easing: Easing.out(Easing.quad)}),
    );
  }, [risen]);
  const riseStyle = useAnimatedStyle(() => ({
    opacity: risen.get(),
    transform: [{translateY: (1 - risen.get()) * RISE_DISTANCE}],
  }));

  const {hasRoomForTypedBefore, keyHeight} =
    inFlowLayout ?? getServingPadLayout(tabHeight);
  const hasTypedBefore = typedBefore.length > 0;
  const shouldShowTypedBefore =
    hasRoomForTypedBefore && (hasTypedBefore || shouldReserveTypedBefore);
  const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;
  const isSize = dimension === 'ml';
  const {min, max} = CONST.DRINK_SERVING_LIMITS[dimension];
  const range = isSize
    ? translate('liveSessionScreen.sizeRange', {min, max})
    : translate('liveSessionScreen.strengthRange', {
        min: getServingLabelParams({ml: 0, abv: min}).abv,
        max: getServingLabelParams({ml: 0, abv: max}).abv,
      });
  const getValueLabel = (value: number) =>
    isSize
      ? translate(
          'liveSessionScreen.servingVolume',
          getServingLabelParams({ml: value, abv: 0}),
        )
      : translate(
          'liveSessionScreen.servingStrength',
          getServingLabelParams({ml: 0, abv: value}),
        );

  return (
    <Animated.View
      ref={padRef}
      style={[
        styles.servingPad,
        inFlowLayout ? styles.servingPadInFlow : styles.servingPadFloating,
        riseStyle,
      ]}
      testID="serving-pad">
      <View style={styles.servingPadHeader}>
        {!!icon && (
          <Icon
            src={icon}
            width={DRINK_ICON_SIZE}
            height={DRINK_ICON_SIZE}
            fill={theme.text}
          />
        )}
        <Text style={styles.servingPadDrinkName} numberOfLines={1}>
          {translate(findDrinkNameTranslationKey(drinkKey))}
        </Text>
        <Text
          accessibilityLiveRegion="polite"
          style={[
            styles.servingPadDimension,
            isOutOfRange && styles.servingPadRange,
          ]}
          testID="serving-pad-dimension">
          {isOutOfRange
            ? range
            : translate(
                isSize
                  ? 'liveSessionScreen.sizeLabel'
                  : 'liveSessionScreen.strengthLabel',
              )}
        </Text>
        <PressableWithFeedback
          accessibilityLabel={translate('common.done')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={onDone}
          style={styles.servingPadDone}
          testID="serving-pad-done">
          <Text style={styles.servingPadDoneText}>
            {translate('common.done')}
          </Text>
        </PressableWithFeedback>
      </View>
      {!!shouldShowTypedBefore && (
        <View
          style={[
            styles.servingPadTypedBefore,
            StyleUtils.getHeight(variables.servingPadChipHeight),
          ]}
          testID="serving-pad-typed-before">
          {!!hasTypedBefore && (
            <Text
              style={[styles.microCapsLabel, styles.flex1]}
              numberOfLines={1}>
              {translate('liveSessionScreen.typedBefore')}
            </Text>
          )}
          {typedBefore.map(value => (
            <PressableWithFeedback
              key={value}
              accessibilityLabel={getValueLabel(value)}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() => onPickValue(value)}
              style={styles.servingPadChip}
              pressStyle={styles.servingPadPressed}
              testID={`serving-pad-typed-${value}`}>
              <Text style={styles.servingPadChipText}>
                {getValueLabel(value)}
              </Text>
            </PressableWithFeedback>
          ))}
        </View>
      )}
      <View style={styles.servingPadKeys}>
        {KEY_ROWS.map(row => (
          <View key={row.join('')} style={styles.servingPadKeyRow}>
            {row.map(padKey => (
              <ServingPadKeyButton
                key={padKey}
                padKey={padKey}
                decimalMark={decimalMark}
                height={keyHeight}
                isDisabled={padKey === DECIMAL_KEY && isSize}
                onPress={() => onKey(padKey)}
              />
            ))}
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

ServingPadKeyButton.displayName = 'ServingPadKeyButton';
ServingPad.displayName = 'ServingPad';

export default ServingPad;
export {fitServingPad, getServingPadLayout};
export type {ServingPadLayout, ServingPadProps};
