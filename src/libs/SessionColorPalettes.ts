import type {SessionColorPalette} from '@src/types/onyx';
import {plusPaletteColors, sessionPaletteColors} from '@styles/theme/colors';
import type {Rgb} from './Color';
import {getContrastRatio, parseHex} from './Color';

type PaletteId = keyof typeof sessionPaletteColors;

const PALETTES: Record<PaletteId, SessionColorPalette> = sessionPaletteColors;

const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];

const DEFAULT_PALETTE_ID: PaletteId = 'classic';

/** A palette that comes with Kiroku Plus. */
type PlusPaletteId = keyof typeof plusPaletteColors;

const PLUS_PALETTES: Record<PlusPaletteId, SessionColorPalette> =
  plusPaletteColors;

const PLUS_PALETTE_IDS = Object.keys(PLUS_PALETTES) as PlusPaletteId[];

/** Proper names, the same in every language. */
const PLUS_PALETTE_NAMES: Record<PlusPaletteId, string> = {
  spritz: 'Spritz',
  absinthe: 'Absinthe',
  merlot: 'Merlot',
  aviation: 'Aviation',
  espressoMartini: 'Espresso Martini',
  happyHour: 'Happy Hour',
};

// The Classic set before it was recolored. Preferences store hex values, not a
// palette id, and every account made until then holds this set, so it is read
// as Classic instead of as a custom palette. All five colors must match.
const LEGACY_CLASSIC_COLORS: SessionColorPalette = {
  green: '#008000',
  yellow: '#FFFF00',
  orange: '#FFA500',
  red: '#FF0000',
  black: '#000000',
};

function isLegacyClassic(palette: SessionColorPalette): boolean {
  const bands = Object.keys(LEGACY_CLASSIC_COLORS) as Array<
    keyof SessionColorPalette
  >;
  return bands.every(
    band =>
      palette[band]?.toLowerCase() ===
      LEGACY_CLASSIC_COLORS[band].toLowerCase(),
  );
}

function isSamePalette(
  a: SessionColorPalette,
  b: SessionColorPalette,
): boolean {
  return (
    a.green === b.green &&
    a.yellow === b.yellow &&
    a.orange === b.orange &&
    a.red === b.red &&
    a.black === b.black
  );
}

function getPaletteIdFromColors(
  palette: SessionColorPalette | undefined,
): PaletteId | null {
  if (!palette) {
    return null;
  }
  if (isLegacyClassic(palette)) {
    return DEFAULT_PALETTE_ID;
  }
  return PALETTE_IDS.find(id => isSamePalette(PALETTES[id], palette)) ?? null;
}

/** Which of the Plus palettes these colors are, if they are one. */
function getPlusPaletteIdFromColors(
  palette: SessionColorPalette | undefined,
): PlusPaletteId | null {
  if (!palette) {
    return null;
  }
  return (
    PLUS_PALETTE_IDS.find(id => isSamePalette(PLUS_PALETTES[id], palette)) ??
    null
  );
}

function resolvePalette(
  palette: SessionColorPalette | undefined,
): SessionColorPalette {
  if (!palette || isLegacyClassic(palette)) {
    return PALETTES[DEFAULT_PALETTE_ID];
  }
  return palette;
}

function rgbLuminance({r, g, b}: Rgb): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function hexLuminance(color: string): number | null {
  const rgb = parseHex(color);
  return rgb ? rgbLuminance(rgb) : null;
}

function isLightHex(color: string): boolean {
  const lum = hexLuminance(color);
  return lum !== null && lum > 0.6;
}

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

// How far to nudge a swatch toward black/white when synthesising a border
// from it. 0.25 lands deep enough to read as an edge on every palette without
// overpowering vivid swatches.
const DERIVED_SWATCH_BORDER_MIX = 0.25;

/**
 * Derives a border color by mixing the swatch toward black on light
 * backgrounds (or white on dark backgrounds), so a palette-colored surface
 * gets a subtle, swatch-harmonious edge that always contrasts the app
 * background (accent rows, swatch chips).
 */
function getDerivedSwatchBorderColor(
  swatch: string,
  background: string,
): string | null {
  const swatchRgb = parseHex(swatch);
  const bgLum = hexLuminance(background);
  if (!swatchRgb || bgLum === null) {
    return null;
  }
  const target = bgLum > 0.5 ? 0 : 255;
  const mix = DERIVED_SWATCH_BORDER_MIX;
  const r = swatchRgb.r * (1 - mix) + target * mix;
  const g = swatchRgb.g * (1 - mix) + target * mix;
  const b = swatchRgb.b * (1 - mix) + target * mix;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/**
 * Mix `color` toward `target` by `amount` (0 = color, 1 = target). Returns
 * `color` unchanged when either input isn't a hex triplet.
 */
function mixHex(color: string, target: string, amount: number): string {
  const a = parseHex(color);
  const b = parseHex(target);
  if (!a || !b) {
    return color;
  }
  const t = Math.max(0, Math.min(1, amount));
  return `#${toHexByte(a.r * (1 - t) + b.r * t)}${toHexByte(
    a.g * (1 - t) + b.g * t,
  )}${toHexByte(a.b * (1 - t) + b.b * t)}`;
}

// The least contrast at which a thin shape still shows against the screen
// (WCAG 1.4.11), and how far a swatch's edge moves toward the text color to get
// there. The first mix is the one the calendar tiles use for their edge.
const MIN_SWATCH_EDGE_CONTRAST = 3;
const SWATCH_EDGE_FIRST_MIX = 0.14;
const SWATCH_EDGE_MIX_STEP = 0.02;

/**
 * The color to outline a swatch in so that its shape shows on `background`.
 * A swatch that shows by itself is its own edge. Any other is mixed toward
 * `text` only as far as it takes, so the edge keeps the swatch's hue.
 */
function getVisibleSwatchEdge(
  swatch: string,
  background: string,
  text: string,
): string {
  let edge = swatch;
  for (
    let mix = SWATCH_EDGE_FIRST_MIX;
    mix <= 1 && getContrastRatio(edge, background) < MIN_SWATCH_EDGE_CONTRAST;
    mix += SWATCH_EDGE_MIX_STEP
  ) {
    edge = mixHex(swatch, text, mix);
  }
  return edge;
}

export type {PaletteId, PlusPaletteId};
export {
  PALETTE_IDS,
  PALETTES,
  PLUS_PALETTE_IDS,
  PLUS_PALETTE_NAMES,
  PLUS_PALETTES,
  DEFAULT_PALETTE_ID,
  getPaletteIdFromColors,
  getPlusPaletteIdFromColors,
  resolvePalette,
  isLightHex,
  mixHex,
  getDerivedSwatchBorderColor,
  getVisibleSwatchEdge,
};
