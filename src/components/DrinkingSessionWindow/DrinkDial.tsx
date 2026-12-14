import React, {useMemo, useState} from 'react';
import {View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@components/Icon';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';

/** The card in the middle is this tall where the screen has the room. */
const CARD_MAX_HEIGHT = 176;
const SIDE_MAX_HEIGHT = 104;
/** What the card holds besides its icon: the name, the count and the gaps. */
const CARD_TEXT_HEIGHT = 64;
const CARD_ICON_SIZES = {min: 32, max: 76};
const SIDE_ICON_SIZE = 34;
const SHORT_SIDE_ICON_SIZE = 26;
/** Small beer shares the beer icon; it is drawn this much smaller to tell them apart. */
const SMALL_BEER_ICON_SCALE = 0.8;
/** A drag counts as a swipe once it has moved this far sideways. */
const SWIPE_START_DISTANCE = 12;
/** Let go this far along and the dial moves on by one drink. */
const SWIPE_DISTANCE = 28;
/** The card follows the thumb by this share of the drag, up to a limit. */
const DRAG_FOLLOW = 0.35;
const DRAG_LIMIT = 36;
/** A new drink slides in from this far to the side. */
const SLIDE_DISTANCE = 36;
const SLIDE_MS = 180;
/** A press this soon after a swipe ends is the swipe's own release, not a tap. */
const PRESS_AFTER_SWIPE_GUARD_MS = 250;

type DialDirection = -1 | 1;

type DrinkDialProps = {
  /** Every drink type on the dial, in the order it steps through them */
  drinkKeys: readonly DrinkKey[];

  /** The drink type in the middle of the dial */
  selectedKey: DrinkKey;

  /** Called with the drink type the dial was moved to */
  onSelect: (drinkKey: DrinkKey) => void;

  /** How many drinks of each type the session holds; types with none are absent */
  counts: Partial<Record<DrinkKey, number>>;
};

type DrinkDialSideProps = {
  drinkKey: DrinkKey;

  /** How many drinks of this type the session holds */
  tally: number;

  /** How tall the middle card is, which the side tiles never exceed */
  cardHeight: number;

  onPress: () => void;
};

function getIconSize(drinkKey: DrinkKey, size: number): number {
  return drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
    ? Math.round(size * SMALL_BEER_ICON_SCALE)
    : size;
}

/** A neighbour of the drink in the middle. A tap moves the dial to it. */
function DrinkDialSide({
  drinkKey,
  tally,
  cardHeight,
  onPress,
}: DrinkDialSideProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const drinkName = translate(findDrinkNameTranslationKey(drinkKey));
  const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;
  const height = Math.min(SIDE_MAX_HEIGHT, cardHeight);
  const iconSize = getIconSize(
    drinkKey,
    height < SIDE_MAX_HEIGHT ? SHORT_SIDE_ICON_SIZE : SIDE_ICON_SIZE,
  );

  return (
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
      aria-checked={false}
      onPress={onPress}
      style={[styles.drinkDialSide, {height}]}
      testID={`drink-dial-row-${drinkKey}`}>
      {!!icon && (
        <Icon
          src={icon}
          width={iconSize}
          height={iconSize}
          fill={theme.textSupporting}
        />
      )}
      <Text style={styles.drinkDialSideName} numberOfLines={1}>
        {drinkName}
      </Text>
    </PressableWithFeedback>
  );
}

/**
 * The drink types as a dial: the one on the card in the middle is the one
 * that gets logged, with its two neighbours either side. A swipe or a tap on
 * a neighbour moves on by one, and it goes round. The dots say how far along
 * the list the dial is.
 *
 * It takes the same props as `DrinkWheel`, so the two can stand in for each
 * other on the session screen.
 */
function DrinkDial({drinkKeys, selectedKey, onSelect, counts}: DrinkDialProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const [carouselHeight, setCarouselHeight] = useState<number>();

  const drinkCount = drinkKeys.length;
  const selectedIndex = Math.max(0, drinkKeys.indexOf(selectedKey));
  const previousKey =
    drinkKeys.at((selectedIndex - 1 + drinkCount) % drinkCount) ?? selectedKey;
  const nextKey = drinkKeys.at((selectedIndex + 1) % drinkCount) ?? selectedKey;

  // How far the card is pulled by a drag, in points.
  const drag = useSharedValue(0);
  // Where a newly picked drink is on its way in: 1 is a full slide from the
  // right, -1 from the left, 0 is at rest.
  const slide = useSharedValue(0);
  // Above zero during a swipe and for a moment after it, to tell the swipe's
  // own release from a tap on a neighbour.
  const swipeGuard = useSharedValue(0);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.abs(slide.get()) * 0.6,
    transform: [{translateX: drag.get() + slide.get() * SLIDE_DISTANCE}],
  }));

  const swipe = useMemo(() => {
    const moveBy = (direction: DialDirection) => {
      onSelect(direction === 1 ? nextKey : previousKey);
    };

    return Gesture.Pan()
      .activeOffsetX([-SWIPE_START_DISTANCE, SWIPE_START_DISTANCE])
      .failOffsetY([-SWIPE_START_DISTANCE, SWIPE_START_DISTANCE])
      .onStart(() => {
        'worklet';

        swipeGuard.set(1);
      })
      .onUpdate(event => {
        'worklet';

        drag.set(
          Math.max(
            -DRAG_LIMIT,
            Math.min(DRAG_LIMIT, event.translationX * DRAG_FOLLOW),
          ),
        );
      })
      .onEnd(event => {
        'worklet';

        swipeGuard.set(
          withDelay(PRESS_AFTER_SWIPE_GUARD_MS, withTiming(0, {duration: 0})),
        );
        drag.set(withTiming(0, {duration: SLIDE_MS}));
        if (Math.abs(event.translationX) < SWIPE_DISTANCE) {
          return;
        }
        // A swipe to the left brings the next drink in from the right.
        const direction: DialDirection = event.translationX < 0 ? 1 : -1;
        slide.set(
          withSequence(
            withTiming(direction, {duration: 0}),
            withTiming(0, {
              duration: SLIDE_MS,
              easing: Easing.out(Easing.cubic),
            }),
          ),
        );
        runOnJS(moveBy)(direction);
      });
  }, [drag, nextKey, onSelect, previousKey, slide, swipeGuard]);

  const stepTo = (direction: DialDirection) => {
    if (swipeGuard.get() > 0) {
      return;
    }
    slide.set(
      withSequence(
        withTiming(direction, {duration: 0}),
        withTiming(0, {duration: SLIDE_MS, easing: Easing.out(Easing.cubic)}),
      ),
    );
    onSelect(direction === 1 ? nextKey : previousKey);
  };

  // The card is as tall as the room the screen leaves, up to its full size,
  // and its icon is what is left once the name and the count are in.
  const cardHeight = Math.min(
    CARD_MAX_HEIGHT,
    carouselHeight ?? CARD_MAX_HEIGHT,
  );
  const iconSize = getIconSize(
    selectedKey,
    Math.max(
      CARD_ICON_SIZES.min,
      Math.min(CARD_ICON_SIZES.max, Math.floor(cardHeight - CARD_TEXT_HEIGHT)),
    ),
  );

  const drinkName = translate(findDrinkNameTranslationKey(selectedKey));
  const icon = DrinkData.find(drink => drink.key === selectedKey)?.icon;
  const tally = counts[selectedKey] ?? 0;
  const hasNeighbours = drinkCount > 1;

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        role={CONST.ROLE.RADIOGROUP}
        accessibilityLabel={translate('liveSessionScreen.drinkWheelLabel')}
        style={styles.drinkDial}
        testID="drink-dial">
        <View
          style={styles.drinkDialCarousel}
          onLayout={(event: LayoutChangeEvent) =>
            setCarouselHeight(event.nativeEvent.layout.height)
          }>
          {!!hasNeighbours && (
            <DrinkDialSide
              drinkKey={previousKey}
              tally={counts[previousKey] ?? 0}
              cardHeight={cardHeight}
              onPress={() => stepTo(-1)}
            />
          )}
          <Animated.View
            accessible
            accessibilityLabel={
              tally > 0
                ? translate('liveSessionScreen.drinkWithCount', {
                    drink: drinkName,
                    count: tally,
                  })
                : drinkName
            }
            role={CONST.ROLE.RADIO}
            aria-checked
            style={[styles.drinkDialCard, {height: cardHeight}, cardStyle]}
            testID={`drink-dial-row-${selectedKey}`}>
            {!!icon && (
              <Icon
                src={icon}
                width={iconSize}
                height={iconSize}
                fill={theme.text}
              />
            )}
            <Text style={styles.drinkDialName} numberOfLines={1}>
              {drinkName}
            </Text>
            <Text
              style={styles.drinkDialTally}
              numberOfLines={1}
              testID={`drink-dial-tally-${selectedKey}`}>
              {tally > 0
                ? translate('liveSessionScreen.countInSession', {count: tally})
                : ''}
            </Text>
          </Animated.View>
          {!!hasNeighbours && (
            <DrinkDialSide
              drinkKey={nextKey}
              tally={counts[nextKey] ?? 0}
              cardHeight={cardHeight}
              onPress={() => stepTo(1)}
            />
          )}
        </View>
        <View style={[styles.drinkDialDots, styles.pointerEventsNone]}>
          {drinkKeys.map(drinkKey => (
            <View
              key={drinkKey}
              style={[
                styles.drinkDialDot,
                drinkKey === selectedKey && styles.drinkDialDotActive,
              ]}
              testID={`drink-dial-dot-${drinkKey}`}
            />
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

DrinkDial.displayName = 'DrinkDial';

export default DrinkDial;
export type {DrinkDialProps};
