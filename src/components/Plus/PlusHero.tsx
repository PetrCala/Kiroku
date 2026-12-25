import {useIsFocused} from '@react-navigation/native';
import React, {useEffect} from 'react';
import {StyleSheet, View} from 'react-native';
import type {StyleProp, TextStyle, ViewStyle} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {PLUS_PALETTE_IDS, PLUS_PALETTES} from '@libs/SessionColorPalettes';
import type {PaletteTone} from '@components/PaletteTile';
import type {SessionColorPalette} from '@src/types/onyx';
import PlusCoin from './PlusCoin';

/** How long a palette stays, and how long the next one takes to come in. */
const HOLD_MS = 3500;
const FADE_MS = 600;

/** For a window as wide as the reference: see docs/premium.md, 9.4. */
const TILE_SIZE = 50;
const MAX_TILE_SIZE = 56;
const TILE_GAP = 6;
/** What's left at the sides of the week, together. */
const SIDE_SPACE = 7;
const DAYS = 7;
/** How far the first row starts above the top edge. */
const ROWS_ABOVE_EDGE = 14;
/** The rows under the status bar. There's one more behind it on a tall one. */
const ROWS = 3;

const COIN_SIZE = 84;
/** How far the coin reaches down from the lower edge of the tiles. */
const COIN_BELOW_TILES = 48;
/** How far the fade does, so that it ends in the plain background. */
const FADE_BELOW_TILES = 28;

const NONE: PaletteTone = 'green';
const LIGHT: PaletteTone = 'yellow';
const MORE: PaletteTone = 'orange';
const MOST: PaletteTone = 'red';

/** The weeks from the bottom up. Mostly days without a drink. */
const WEEKS: readonly PaletteTone[][] = [
  [NONE, NONE, LIGHT, NONE, MORE, MORE, LIGHT],
  [NONE, MORE, NONE, NONE, LIGHT, MOST, NONE],
  [NONE, NONE, NONE, LIGHT, MORE, NONE, NONE],
  [LIGHT, NONE, NONE, NONE, NONE, MORE, NONE],
  [NONE, NONE, LIGHT, NONE, NONE, LIGHT, NONE],
];

const ALL_PALETTES = PLUS_PALETTE_IDS.map(id => PLUS_PALETTES[id]);

type ToneStyles = {
  tile: StyleProp<ViewStyle>;
  label: StyleProp<TextStyle>;
};

/** What all the days of one tone look like, on the way from palette to palette. */
function useToneStyles(
  tone: PaletteTone,
  palettes: SessionColorPalette[],
  tileSize: number,
  progress: SharedValue<number>,
): ToneStyles {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  // The first one again at the end, so the round closes without a jump.
  const looks = [...palettes, palettes[0]].map(palette => {
    const marking = {color: palette[tone], isAlcoholFree: tone === NONE};
    const {backgroundColor, borderColor} =
      StyleUtils.getSessionsCalendarDayCellStyle(marking, false, tileSize);
    const {color} = StyleUtils.getSessionsCalendarDayLabelStyle(marking, false);
    return {
      fill: String(backgroundColor),
      edge: String(borderColor),
      ink: String(color),
    };
  });
  const stops = looks.map((_look, index) => index);
  const fills = looks.map(({fill}) => fill);
  const edges = looks.map(({edge}) => edge);
  const inks = looks.map(({ink}) => ink);
  const marking = {color: palettes[0][tone], isAlcoholFree: tone === NONE};

  const animatedTile = useAnimatedStyle(() => {
    const at = progress.get() % (stops.length - 1);
    return {
      backgroundColor: interpolateColor(at, stops, fills),
      borderColor: interpolateColor(at, stops, edges),
    };
  });
  const animatedLabel = useAnimatedStyle(() => ({
    color: interpolateColor(progress.get() % (stops.length - 1), stops, inks),
  }));

  return {
    tile: [
      StyleUtils.getSessionsCalendarDayCellStyle(marking, false, tileSize),
      animatedTile,
    ],
    label: [
      styles.plusHeroLabel,
      StyleUtils.getSessionsCalendarDayLabelStyle(marking, false),
      animatedLabel,
    ],
  };
}

type PlusHeroProps = {
  /** How wide the page is. */
  width: number;

  /** The status bar, which the tiles go behind. */
  topInset: number;

  /**
   * The palette to stay on. Without one the tiles go through all that come with
   * Plus.
   */
  palette?: SessionColorPalette;
};

/**
 * The top of the page of Kiroku Plus: weeks of the calendar that change their
 * palette every few seconds and fade into the screen, with the coin on their
 * lower edge. Decoration, so a screen reader skips it. With reduce motion on it
 * stands still, and while something covers the screen nothing runs.
 */
function PlusHero({width, topInset, palette}: PlusHeroProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const isFocused = useIsFocused();
  const isMotionReduced = useReducedMotion();
  const progress = useSharedValue(0);

  const palettes = palette ? [palette] : ALL_PALETTES;
  const count = palettes.length;
  const isMoving = count > 1 && isFocused && !isMotionReduced;

  useEffect(() => {
    if (!isMoving) {
      return;
    }
    const start = Math.round(progress.get()) % count;
    progress.set(start);
    progress.set(
      withRepeat(
        withSequence(
          ...Array.from({length: count}, (_step, index) =>
            withDelay(
              HOLD_MS,
              withTiming(start + index + 1, {
                duration: FADE_MS,
                easing: Easing.inOut(Easing.ease),
              }),
            ),
          ),
        ),
        -1,
      ),
    );
    // Ends the change that's under way, and the round with it.
    return () => {
      progress.set(withTiming(Math.round(progress.get()), {duration: FADE_MS}));
    };
  }, [isMoving, count, progress]);

  const tileSize = Math.min(
    MAX_TILE_SIZE,
    (width - (DAYS - 1) * TILE_GAP - SIDE_SPACE) / DAYS,
  );
  const pitch = tileSize + TILE_GAP;
  const tilesBottom =
    topInset +
    ROWS * pitch -
    TILE_GAP -
    ROWS_ABOVE_EDGE * (tileSize / TILE_SIZE);
  const rowCount = Math.min(
    WEEKS.length,
    Math.ceil((tilesBottom + TILE_GAP) / pitch),
  );
  const weeks = WEEKS.slice(0, rowCount).reverse();
  const height = tilesBottom + COIN_BELOW_TILES;
  const fadeHeight = tilesBottom + FADE_BELOW_TILES;

  const toneStyles = {
    green: useToneStyles(NONE, palettes, tileSize, progress),
    yellow: useToneStyles(LIGHT, palettes, tileSize, progress),
    orange: useToneStyles(MORE, palettes, tileSize, progress),
    red: useToneStyles(MOST, palettes, tileSize, progress),
  };

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={StyleUtils.getHeight(height)}
      testID="plus-hero">
      <View
        style={[
          styles.plusHeroRows,
          StyleUtils.getTop(tilesBottom - rowCount * pitch + TILE_GAP),
        ]}>
        {weeks.map((week, row) => (
          // The weeks and the days never change places.
          // eslint-disable-next-line react/no-array-index-key
          <View key={row} style={styles.plusHeroRow}>
            {week.map((tone, column) => {
              const {tile, label} = toneStyles[tone as keyof typeof toneStyles];
              const day = row * DAYS + column + 1;
              return (
                <Animated.View key={day} style={tile}>
                  <Animated.Text allowFontScaling={false} style={label}>
                    {day}
                  </Animated.Text>
                </Animated.View>
              );
            })}
          </View>
        ))}
      </View>
      <View style={[StyleSheet.absoluteFill, StyleUtils.getHeight(fadeHeight)]}>
        <LinearGradient
          colors={[
            StyleUtils.getColorWithOpacity(theme.appBG, 0),
            StyleUtils.getColorWithOpacity(theme.appBG, 0),
            theme.appBG,
            theme.appBG,
          ]}
          locations={[
            0,
            (topInset + 35) / fadeHeight,
            (tilesBottom + 14) / fadeHeight,
            1,
          ]}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View
        style={[styles.plusHeroCoin, StyleUtils.getTop(height - COIN_SIZE)]}>
        <View style={styles.plusHeroCoinShadow} />
        <PlusCoin size={COIN_SIZE} />
      </View>
    </View>
  );
}

PlusHero.displayName = 'PlusHero';

export default PlusHero;
export type {PlusHeroProps};
