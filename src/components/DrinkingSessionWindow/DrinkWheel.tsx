import React, {useEffect, useMemo} from 'react';
import {View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import Icon from '@components/Icon';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';

const ROW_HEIGHT = variables.drinkWheelRowHeight;
const ICON_SIZE = 34;
/** Small beer shares the beer icon; it is drawn this much smaller to tell them apart. */
const SMALL_BEER_ICON_SCALE = 0.8;
/** A drag counts as turning the wheel once it has moved this far up or down. */
const TURN_START_DISTANCE = 8;
/** How far a flick carries the wheel on: this many seconds at its release speed. */
const FLICK_SECONDS = 0.12;
const SETTLE_MS = 220;
/** A press this soon after a turn ends is the turn's own release, not a tap. */
const PRESS_AFTER_TURN_GUARD_MS = 250;
/** How a row fades with its distance from the centre, in rows. */
const FADE_DISTANCES = [0, 1, 2, 3];
const FADE_OPACITIES = [1, 0.55, 0.28, 0.1];
/** How small a row's icon and name are once it is a row or more away. */
const NEIGHBOUR_SCALE = 0.88;

type DrinkWheelProps = {
  /** Every drink type on the wheel, in the order it shows them */
  drinkKeys: readonly DrinkKey[];

  /** The drink type in the middle of the wheel */
  selectedKey: DrinkKey;

  /** Called with the drink type the wheel was turned to, or whose row was tapped */
  onSelect: (drinkKey: DrinkKey) => void;

  /** How many drinks of each type the session holds; types with none are absent */
  counts: Partial<Record<DrinkKey, number>>;
};

type DrinkWheelRowProps = {
  drinkKey: DrinkKey;

  /** Where the row sits in the wheel's order */
  index: number;

  /** How many rows the wheel has */
  rowCount: number;

  /** Which row is at the centre, as a fraction while the wheel is moving */
  position: SharedValue<number>;

  /** How many drinks of this type the session holds */
  tally: number;

  isSelected: boolean;

  onPress: () => void;
};

/**
 * `offset` rows from the centre, taken the short way round a wheel of
 * `rowCount` rows. This is what makes the wheel go round: the row after the
 * last one is the first.
 */
function wrapOffset(offset: number, rowCount: number): number {
  'worklet';

  const half = rowCount / 2;
  const wrapped = offset % rowCount;
  if (wrapped > half) {
    return wrapped - rowCount;
  }
  if (wrapped < -half) {
    return wrapped + rowCount;
  }
  return wrapped;
}

function DrinkWheelRow({
  drinkKey,
  index,
  rowCount,
  position,
  tally,
  isSelected,
  onPress,
}: DrinkWheelRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  // Every row is drawn at the centre and moved from there by how far the
  // wheel has to turn to reach it. Rows a long way round are outside the
  // wheel's frame, which is where they change sides.
  const rowStyle = useAnimatedStyle(() => {
    const offset = wrapOffset(index - position.get(), rowCount);
    return {
      opacity: interpolate(
        Math.abs(offset),
        FADE_DISTANCES,
        FADE_OPACITIES,
        Extrapolation.CLAMP,
      ),
      transform: [{translateY: offset * ROW_HEIGHT}],
    };
  });
  // Only the icon and name grow as the row comes to the middle. They sit on
  // the wheel's centre line and grow about it, so a turning wheel moves
  // nothing sideways. The count is left out and stays where it is.
  const labelStyle = useAnimatedStyle(() => ({
    transform: [
      {
        scale: interpolate(
          Math.abs(wrapOffset(index - position.get(), rowCount)),
          [0, 1],
          [1, NEIGHBOUR_SCALE],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const drinkName = translate(findDrinkNameTranslationKey(drinkKey));
  const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;
  const iconSize =
    drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
      ? Math.round(ICON_SIZE * SMALL_BEER_ICON_SCALE)
      : ICON_SIZE;

  return (
    <Animated.View style={[styles.drinkWheelRow, rowStyle]}>
      <PressableWithFeedback
        accessibilityLabel={
          tally > 0
            ? translate('liveSessionScreen.drinkWithCount', {
                drink: drinkName,
                count: tally,
              })
            : drinkName
        }
        role={CONST.ROLE.RADIO}
        aria-checked={isSelected}
        onPress={onPress}
        style={styles.drinkWheelRowContent}
        testID={`drink-wheel-row-${drinkKey}`}>
        <Animated.View
          style={[styles.drinkWheelRowLabel, labelStyle]}
          testID={`drink-wheel-label-${drinkKey}`}>
          <View style={styles.drinkWheelRowIcon}>
            {!!icon && (
              <Icon
                src={icon}
                width={iconSize}
                height={iconSize}
                fill={theme.text}
              />
            )}
          </View>
          <Text style={styles.drinkWheelRowName} numberOfLines={1}>
            {drinkName}
          </Text>
        </Animated.View>
        {/* Always there, with or without a count in it: its width is what
            the row's left padding balances. */}
        <View style={styles.drinkWheelRowTallyBox}>
          {tally > 0 && (
            <Text
              style={styles.drinkWheelRowTally}
              testID={`drink-wheel-tally-${drinkKey}`}>
              {tally}
            </Text>
          )}
        </View>
      </PressableWithFeedback>
    </Animated.View>
  );
}

/**
 * The drink types as a wheel: the one in the middle is the one that gets
 * logged. A drag or a flick turns it, a tap on a row brings that row to the
 * middle, and it goes round, so no type is more than half the list away.
 *
 * The wheel only picks. It is turned by one gesture on every platform, not by
 * a scroll view, so it snaps and wraps the same way on a phone and in a
 * browser.
 */
function DrinkWheel({
  drinkKeys,
  selectedKey,
  onSelect,
  counts,
}: DrinkWheelProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const rowCount = drinkKeys.length;
  const selectedIndex = Math.max(0, drinkKeys.indexOf(selectedKey));

  // Which row is at the centre. It is not kept within the list: it counts on
  // as the wheel goes round, and the rows work out where that puts them.
  const position = useSharedValue(selectedIndex);
  const turnStart = useSharedValue(0);
  // Where the wheel is heading, so a selection that arrives while it is still
  // moving is measured from there and not from wherever it has got to.
  const target = useSharedValue(selectedIndex);
  // Above zero during a turn and for a moment after it, to tell the turn's
  // own release from a tap on a row.
  const turnGuard = useSharedValue(0);

  useEffect(() => {
    const heading = target.get();
    const rowsToTurn = wrapOffset(selectedIndex - heading, rowCount);
    if (rowsToTurn === 0) {
      return;
    }
    target.set(heading + rowsToTurn);
    position.set(
      withTiming(heading + rowsToTurn, {
        duration: SETTLE_MS,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [position, rowCount, selectedIndex, target]);

  const turn = useMemo(() => {
    const selectRowAt = (settledPosition: number) => {
      const drinkKey = drinkKeys.at(
        ((settledPosition % rowCount) + rowCount) % rowCount,
      );
      if (drinkKey) {
        onSelect(drinkKey);
      }
    };

    return Gesture.Pan()
      .activeOffsetY([-TURN_START_DISTANCE, TURN_START_DISTANCE])
      .onStart(() => {
        'worklet';

        cancelAnimation(position);
        turnStart.set(position.get());
        turnGuard.set(1);
      })
      .onUpdate(event => {
        'worklet';

        position.set(turnStart.get() - event.translationY / ROW_HEIGHT);
      })
      .onEnd(event => {
        'worklet';

        turnGuard.set(
          withDelay(PRESS_AFTER_TURN_GUARD_MS, withTiming(0, {duration: 0})),
        );
        const coasted =
          position.get() - (event.velocityY * FLICK_SECONDS) / ROW_HEIGHT;
        const settled = Math.round(coasted);
        target.set(settled);
        position.set(
          withTiming(settled, {
            duration: SETTLE_MS,
            easing: Easing.out(Easing.cubic),
          }),
        );
        runOnJS(selectRowAt)(settled);
      });
  }, [drinkKeys, onSelect, position, rowCount, target, turnGuard, turnStart]);

  return (
    <GestureDetector gesture={turn} touchAction="pan-x">
      <View
        role={CONST.ROLE.RADIOGROUP}
        accessibilityLabel={translate('liveSessionScreen.drinkWheelLabel')}
        style={styles.drinkWheel}
        testID="drink-wheel">
        <View style={[styles.drinkWheelBand, styles.pointerEventsNone]} />
        {drinkKeys.map((drinkKey, index) => (
          <DrinkWheelRow
            key={drinkKey}
            drinkKey={drinkKey}
            index={index}
            rowCount={rowCount}
            position={position}
            tally={counts[drinkKey] ?? 0}
            isSelected={drinkKey === selectedKey}
            onPress={() => {
              if (turnGuard.get() > 0) {
                return;
              }
              onSelect(drinkKey);
            }}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

DrinkWheel.displayName = 'DrinkWheel';

export default DrinkWheel;
export {wrapOffset};
export type {DrinkWheelProps};
