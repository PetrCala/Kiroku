import React from 'react';
import {View} from 'react-native';
import PaletteTile from '@components/PaletteTile';
import type {PaletteTone} from '@components/PaletteTile';
import SessionScale from '@components/SessionScale';
import Text from '@components/Text';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import type {SessionColorPalette} from '@src/types/onyx';

type WeekCell = {
  day: number;
  slot: keyof SessionColorPalette;
  units: number;
};

// A representative week — 3 rest days + 4 active days covering each severity
// once. Keeps the preview honest about what a normal week looks like rather
// than showing every cell maxed out.
const WEEK_OVERLAY: readonly WeekCell[] = [
  {day: 10, slot: 'green', units: 0},
  {day: 11, slot: 'yellow', units: 3},
  {day: 12, slot: 'green', units: 0},
  {day: 13, slot: 'orange', units: 7},
  {day: 14, slot: 'red', units: 12},
  {day: 15, slot: 'black', units: 20},
  {day: 16, slot: 'green', units: 0},
];

type PaletteWeekPreviewProps = {
  /** The palette whose colors fill the preview week. */
  palette: SessionColorPalette;
};

type PreviewDay = {day: number; tone: PaletteTone; units?: number};

// The same for the two weeks there are with Kiroku Plus on.
const TWO_WEEKS: readonly PreviewDay[][] = [
  [
    {day: 7, tone: 'green'},
    {day: 8, tone: 'green'},
    {day: 9, tone: 'green'},
    {day: 10, tone: 'yellow', units: 4},
    {day: 11, tone: 'orange', units: 6},
    {day: 12, tone: 'green'},
    {day: 13, tone: 'green'},
  ],
  [
    {day: 14, tone: 'green'},
    {day: 15, tone: 'orange', units: 5},
    {day: 16, tone: 'green'},
    {day: 17, tone: 'green'},
    {day: 18, tone: 'yellow', units: 3},
    {day: 19, tone: 'red', units: 9},
    {day: 20, tone: 'green'},
  ],
];
const MAX_TILE = 42;
const DAYS_IN_WEEK = 7;
/** What a narrow phone needs beside the tiles: the margins, the card's and the gaps. */
const AROUND_TILES = 2 * 16 + 2 * 14 + (DAYS_IN_WEEK - 1) * 6;

/** How big a day is so that a week fits into the card. */
function getTileSize(windowWidth: number): number {
  return Math.min(
    MAX_TILE,
    Math.floor((windowWidth - AROUND_TILES) / DAYS_IN_WEEK),
  );
}

/** One night of the strip under them: its drinks, from the lightest color up. */
const NIGHT: ReadonlyArray<{tone: PaletteTone; units: number}> = [
  {tone: 'yellow', units: 2},
  {tone: 'yellow', units: 2},
  {tone: 'orange', units: 2},
  {tone: 'orange', units: 2},
  {tone: 'red', units: 2},
];
const NIGHT_UNITS = 10;

/** Two weeks of the calendar and a night's strip, the two places a palette shows. */
function TwoWeekPreview({palette}: PaletteWeekPreviewProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {windowWidth} = useWindowDimensions();
  const size = getTileSize(windowWidth);

  return (
    <View style={[styles.ph4, styles.pv2, styles.appBG]}>
      <View style={styles.plusPalettePreview} testID="palette-preview">
        {TWO_WEEKS.map(week => (
          <View key={week[0].day} style={styles.plusHeroRow}>
            {week.map(({day, tone, units}) => (
              <PaletteTile
                key={day}
                palette={palette}
                tone={tone}
                day={day}
                units={units}
                size={size}
              />
            ))}
          </View>
        ))}
        <SessionScale
          blocks={NIGHT.map(({tone, units}) => ({
            units,
            color: palette[tone],
          }))}
          units={NIGHT_UNITS}
          surfaceColor={theme.cardSoftBG}
          style={styles.plusPalettePreviewScale}
        />
      </View>
    </View>
  );
}

TwoWeekPreview.displayName = 'TwoWeekPreview';

function WeekPreview({palette}: PaletteWeekPreviewProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  // Subtle brand-tinted frame so the preview reads as a distinct surface.
  const accentTint = `${theme.appColor}1F`;

  return (
    <View style={[styles.ph5, styles.pv2, styles.appBG]}>
      <View
        style={[
          styles.overflowHidden,
          styles.p3,
          styles.flexRow,
          styles.justifyContentBetween,
          styles.paletteWeekPreviewCard,
          StyleUtils.getBorderColorStyle(accentTint),
        ]}>
        {WEEK_OVERLAY.map(cell => {
          const marking = {
            color: palette[cell.slot],
            isAlcoholFree: cell.slot === 'green',
          };
          const unitsText = cell.units > 0 ? String(cell.units) : '';
          return (
            <View
              key={cell.day}
              style={StyleUtils.getSessionsCalendarDayCellStyle(
                marking,
                false,
              )}>
              <Text
                style={StyleUtils.getSessionsCalendarDayLabelStyle(
                  marking,
                  false,
                )}>
                {cell.day}
              </Text>
              {unitsText !== '' && (
                <Text
                  style={StyleUtils.getSessionsCalendarDayUnitsTextStyle(
                    marking,
                  )}>
                  {unitsText}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

WeekPreview.displayName = 'WeekPreview';

/**
 * A live, calendar-styled preview of a single week rendered with the given
 * palette. Shared by the palette list screen and the custom palette editor so
 * both show the colors exactly as the real calendar would.
 *
 * With Kiroku Plus on it's two weeks and a strip, since its palettes are bought
 * for how they look there.
 */
function PaletteWeekPreview({palette}: PaletteWeekPreviewProps) {
  const isPlusPlanOn = useIsPlusPlanOn();
  return isPlusPlanOn ? (
    <TwoWeekPreview palette={palette} />
  ) : (
    <WeekPreview palette={palette} />
  );
}

PaletteWeekPreview.displayName = 'PaletteWeekPreview';

export default PaletteWeekPreview;
