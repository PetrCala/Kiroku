import {getVisibleSwatchEdge, mixHex} from '@libs/SessionColorPalettes';
import type {ThemeColors} from '@styles/theme/types';
import type {SessionColorPalette} from '@src/types/onyx';

/** A fill and the outline that makes it show on the card. */
type ChartTone = {
  fill: string;
  edge: string;
};

/**
 * The kinds of day, in the calendar's order. The first four are the steps of
 * `getUnitsScaleStep`; a blackout is its own, whatever the units.
 */
const DAY_TONE = {
  ALCOHOL_FREE: 0,
  LIGHT: 1,
  MEDIUM: 2,
  HEAVY: 3,
  BLACKOUT: 4,
} as const;

/** How much of its colour an alcohol-free day carries, as on a calendar tile. */
const ALCOHOL_FREE_TINT = 0.35;

/**
 * The person's own colours as the calendar paints them, for a card: an
 * alcohol-free day as the calendar's pale tint, and an edge around whatever
 * wouldn't show on the card by itself (black in the dark theme, pale yellow in
 * the light one).
 */
function getDayTones(
  palette: SessionColorPalette,
  theme: Pick<ThemeColors, 'cardBG' | 'text'>,
): ChartTone[] {
  const fills = [
    mixHex(theme.cardBG, palette.green, ALCOHOL_FREE_TINT),
    palette.yellow,
    palette.orange,
    palette.red,
    palette.black,
  ];
  return fills.map(fill => ({
    fill,
    edge: getVisibleSwatchEdge(fill, theme.cardBG, theme.text),
  }));
}

/** Ink, for bars that don't stand for a kind of day: a colour would say they do. */
function getInkTones(theme: Pick<ThemeColors, 'chartInk'>): ChartTone[] {
  return [{fill: theme.chartInk, edge: theme.chartInk}];
}

export {DAY_TONE, getDayTones, getInkTones};
export type {ChartTone};
