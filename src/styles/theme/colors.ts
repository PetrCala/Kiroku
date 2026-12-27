import type {Color} from './types';

/**
 * DO NOT import colors.ts into components. Use the `useTheme` and `useThemeStyles` hooks instead.
 */
const colors = {
  // Brand Colors
  black: '#000000',
  white: '#FFFFFF',
  yellow: '#FFFF99',
  yellowHover: '#FFE072',
  yellowPressed: '#FFC457',
  yellowStrong: '#F5C400',
  // Backdrop baked into the app icons (and the adaptive-icon background).
  // The full-color mascot carries the brand yellow in its own body, so the
  // icon field is white, not yellowStrong. The boot splash stays yellowStrong
  // and shows the white-chip splash master instead. Both are synced outward
  // by scripts/sync-brand-colors.mjs; edit here, then run that script.
  brandIconBg: '#FFFFFF',
  red: '#FF4949',
  redHover: '#DB2A2A',
  transparent: 'transparent',

  // Too faint to see. On a view it's enough to catch a touch.
  nearlyTransparent: 'rgba(0, 0, 0, 0.005)',

  // Google's sign-in button, as their guidelines want it
  googleButtonBorder: '#DADCE0',
  googleButtonText: '#1F1F1F',

  // The sky behind the morning recap: the night, then the morning over it
  nightSkyDark: '#141C2C',
  morningSkyDark: '#4F6FA3',
  nightSkyLight: '#DCE4F1',
  morningSkyLight: '#8FB6EA',

  // Dark Mode Theme Colors
  productDark100: '#0D1117', // appBG
  productDark150: '#11161D', // soft card (between appBG and card)
  productDark200: '#151B23', // card
  productDark300: '#212830', // search
  productDark350: '#262D36', // skeleton base
  productDark400: '#3D444D', // border
  productDark500: '#1E2329', // button hovered
  productDark600: '#23282D', // button pressed
  productDark650: '#6B727B', // chart comparison (3.6:1 on the card)
  productDark700: '#9198A1', // icon
  productDark750: '#B9C0C7', // chart ink (9.4:1 on the card)
  productDark800: '#E1E7ED', // text supporting
  productDark900: '#F0F6FC', // text

  // Light Mode Theme Colors
  productLight100: '#FFFFFF', // appBG
  productLight150: '#FAFBFC', // soft card (between appBG and card)
  productLight200: '#F6F8FA', // card
  productLight300: '#F6F8FA', // search // TODO: same as card, pick its own shade
  productLight350: '#E5E9ED', // skeleton base
  productLight400: '#D0D9E0', // border
  productLight500: '#F2F3F4', // button hovered
  productLight600: '#EDEEEF', // button pressed
  productLight650: '#838C96', // chart comparison (3.2:1 on the card)
  productLight700: '#59636E', // icon
  productLight750: '#444B54', // chart ink (8.3:1 on the card)
  productLight800: '#2F3339', // text supporting
  productLight900: '#1F2329', // text

  // Brand Colors from Figma
  blue100: '#B0D9FF',
  blue300: '#5AB0FF',
  blue500: '#0676DE',
  blue600: '#0164BF',

  yellow200: '#FFED8F',
  yellow400: '#FED607',
  yellow600: '#D18000',
  yellow700: '#722B03',

  pink100: '#FCDCFF',
  pink300: '#F9B5FE',
  pink500: '#E96DF2',
  pink600: '#CF4CD9',
  pink700: '#712A76',
  pink800: '#49225B',

  orange100: '#FFF3E0',
  orange200: '#FFE0B2',
  orange300: '#FFCC80',
  orange800: '#EF6C00',

  // Drink-type categorical palette for Statistics (Breakdown donut + per-type
  // multiples, Trends "drink mix over time"). The drink→color mapping and a
  // one-line palette switch live in `@libs/Statistics/drinkKeyMeta`. These
  // intentionally include red / green / brown: that's the *categorical* drink
  // palette, exempt from the §3 yellow→orange "intensity/severity" tone rule.
  // Single stops (not full 100 to 900 scales); standard Tailwind names where the
  // hex is an exact stop, descriptive names otherwise.
  //
  // "Vivid & distinct" (active palette):
  gold: '#FFD23F',
  amber500: '#F59E0B',
  burgundy: '#B0233A',
  emerald400: '#34D399',
  chestnut: '#7C4A2D',
  magenta: '#EC4899',
  indigo400: '#818CF8',
  // "True to glass" (naturalistic alternative palette):
  straw: '#F3D250',
  ochre: '#E09F1E',
  maroon: '#8C2F39',
  sage: '#BFD9D6',
  cocoa: '#7A4A2B',
  coral: '#E0566E',
  mauve: '#6E6A86',
} satisfies Record<string, Color>;

/**
 * Session severity palettes (green → yellow → orange → red → black).
 * Consumed by `src/libs/SessionColorPalettes.ts`. The keys here are the palette ids;
 * adding a new palette = one new entry. PaletteId, PALETTE_IDS, and PALETTES all derive from this.
 *
 * "Classic" is a calmer traffic-light set. Accounts made before it changed hold the old CSS named
 * colors as hex values; `src/libs/SessionColorPalettes.ts` reads that exact set as Classic.
 * "Brand" and "pink" pull from the shared color tokens above to stay consistent with app theming.
 */
const sessionPaletteColors = {
  classic: {
    green: '#3DA35D',
    yellow: '#FFD21F',
    orange: '#FF9226',
    red: '#F0443A',
    black: '#000000',
  },
  sunset: {
    green: '#5C8A3A',
    yellow: '#F2C14E',
    orange: '#F08A4B',
    red: '#C8412B',
    black: '#1A0F0A',
  },
  ocean: {
    green: '#3B9C8B',
    yellow: '#6FB8D6',
    orange: '#3F7EA5',
    red: '#1F3A6E',
    black: '#0A1530',
  },
  mono: {
    green: '#D0D0D0',
    yellow: '#9A9A9A',
    orange: '#6A6A6A',
    red: '#3A3A3A',
    black: '#000000',
  },
  colorblindSafe: {
    green: '#117733',
    yellow: '#DDCC77',
    orange: '#E69F00',
    red: '#CC3311',
    black: '#000000',
  },
  brand: {
    // Anchored on yellowStrong (the actual app brand color used by theme.appColor)
    // so the Brand palette feels native against the rest of the UI.
    green: colors.yellow200,
    yellow: colors.yellowStrong,
    orange: colors.yellow600,
    red: colors.yellow700,
    black: '#000000',
  },
  pink: {
    green: colors.pink100,
    yellow: colors.pink300,
    orange: colors.pink500,
    red: colors.red,
    black: '#000000',
  },
};

/**
 * The palettes that come with Kiroku Plus, named for drinks (docs/premium.md,
 * 3.3). Apart from the ones above, because a palette in that set shows to
 * everybody. In the order they're offered.
 */
const plusPaletteColors = {
  spritz: {
    green: '#FFD9A0',
    yellow: '#FFB14A',
    orange: '#FF7A2F',
    red: '#D8402B',
    black: '#3A0F0A',
  },
  absinthe: {
    green: '#D6F5B0',
    yellow: '#9BE05A',
    orange: '#3FB86B',
    red: '#147A5A',
    black: '#06231C',
  },
  merlot: {
    green: '#F3C6D0',
    yellow: '#D9738E',
    orange: '#A9305A',
    red: '#7E1744',
    black: '#1E0410',
  },
  aviation: {
    green: '#D9CCF7',
    yellow: '#A88BE8',
    orange: '#6F5BC9',
    red: '#4A40A8',
    black: '#100E2B',
  },
  espressoMartini: {
    green: '#EAD9C3',
    yellow: '#C49A6C',
    orange: '#8C5E3A',
    red: '#5E3C27',
    black: '#140B07',
  },
  happyHour: {
    green: '#FFE066',
    yellow: '#FF8FA3',
    orange: '#F0509A',
    red: '#8A3FD1',
    black: '#1B0B3A',
  },
};

// The hairline rim of the round floating button: the ink on its yellow, at
// 14%, so it keeps an edge where what's behind it is pale or amber.
const FLOATING_ACTION_BUTTON_RIM = 'inset 0 0 0 1px rgba(31, 35, 41, 0.14)';

/** Values for `boxShadow`, the same in both themes. */
const shadows = {
  // The rim, then a tight shadow under a soft one.
  floatingActionButton: `${FLOATING_ACTION_BUTTON_RIM}, 0 1px 3px rgba(0, 0, 0, 0.2), 0 6px 16px rgba(0, 0, 0, 0.24)`,
  floatingActionButtonRim: FLOATING_ACTION_BUTTON_RIM,
  devMenuButton: '0 2px 8px rgba(0, 0, 0, 0.2)',
  feedIntroPreview: '0 8px 32px rgba(0, 0, 0, 0.12)',
  // Under the coin on the plan's page.
  plusCoin: '0 6px 16px rgba(0, 0, 0, 0.4)',
  modal: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',
  popoverMenu: '0px 4px 12px 0px rgba(0, 0, 0, 0.06)',
  // Upward, onto what the number pad covers.
  servingPad: '0 -10px 32px rgba(0, 0, 0, 0.4)',
  sessionFeedFloatingButton: '0 4px 12px rgba(0, 0, 0, 0.16)',
  toast: '0 8px 24px rgba(0, 0, 0, 0.45)',
} satisfies Record<string, string>;

export {plusPaletteColors, sessionPaletteColors, shadows};
export default colors;
