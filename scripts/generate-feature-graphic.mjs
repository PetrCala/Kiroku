/**
 * Generate the Google Play "feature graphic" (the 1024×500 banner shown at the
 * top of the Play Store listing) from the brand master art.
 *
 * Mirrors the established banner layout: a diagonal gold gradient field, the
 * app icon shown as a rounded "squircle" tile with a soft drop shadow on the
 * left, and the white "Kiroku" wordmark + tagline on the right. There is one
 * banner per Play listing language, and only the tagline differs.
 *
 * Single source of truth: the rendered production app icon
 * (`AppIcon~ios-marketing.png`, emitted by generate-icons.mjs from the mascot
 * master). Text is baked to glyph paths via `text-to-svg` so the render does
 * not depend on the Expensify typeface being installed system-wide (same trick
 * generate-icons.mjs uses for the variant badges).
 *
 * Run:  node scripts/generate-feature-graphic.mjs
 *       node scripts/generate-feature-graphic.mjs --out <dir>   # a look first
 *
 * Output: fastlane/metadata/android/<language>/images/featureGraphic.png
 *         (the path `fastlane supply` reads for the Play Store feature graphic),
 *         or <dir>/<language>.png with --out.
 *
 * COMMITTING THE OUTPUT PUBLISHES IT. Every non-production Android deploy runs
 * `upload_beta_to_play_store`, which pushes everything under
 * fastlane/metadata/android to the live listing, images included. So use --out
 * to look at a change, and commit the PNGs only when they may go live.
 *
 * Requires: sharp, text-to-svg (already dev-deps, used by generate-icons.mjs).
 */

import sharp from 'sharp';
import TextToSVG from 'text-to-svg';
import {join, dirname, resolve} from 'path';
import {fileURLToPath} from 'url';
import {mkdirSync} from 'fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ─── Output spec (Google Play feature graphic — EXACT required size) ──────────
const WIDTH = 1024;
const HEIGHT = 500;
const OUT_FLAG = process.argv.indexOf('--out');
const OUT_DIR = OUT_FLAG === -1 ? undefined : process.argv[OUT_FLAG + 1];
if (OUT_FLAG !== -1 && !OUT_DIR) {
  throw new Error('--out needs a folder');
}
const getOutputPath = language =>
  OUT_DIR
    ? join(resolve(OUT_DIR), `${language}.png`)
    : join(
        ROOT,
        `fastlane/metadata/android/${language}/images/featureGraphic.png`,
      );

// ─── Source art ───────────────────────────────────────────────────────────────
// The shipped app icon (pencil-beer mascot on the white field). Rounded into a
// squircle tile to mirror how the icon reads on the store.
const APP_ICON = join(
  ROOT,
  'ios/kiroku/Images.xcassets/AppIcon.appiconset/AppIcon~ios-marketing.png',
);

// ─── Copy ─────────────────────────────────────────────────────────────────────
const WORDMARK = 'Kiroku';
// By Play listing language, broken into lines by hand. Czech never ends a line on
// a one-letter preposition, so "s přáteli" stays together.
const TAGLINES = {
  'en-US': ['Keep track of your', 'alcohol adventures', 'with your friends.'],
  'cs-CZ': [
    'Měj přehled o svých',
    'alkoholových dobrodružstvích',
    'spolu s přáteli.',
  ],
};
const TEXT_COLOR = '#FFFFFF';

const FONT_BOLD = TextToSVG.loadSync(
  join(ROOT, 'assets/fonts/native/ExpensifyNeue-Bold.otf'),
);
const FONT_REG = TextToSVG.loadSync(
  join(ROOT, 'assets/fonts/native/ExpensifyNeue-Regular.otf'),
);

// ─── Brand gradient (diagonal: lighter gold TL → deeper amber BR) ─────────────
// Sampled from the reference banner.
const GRADIENT = [
  {offset: 0, color: '#FAD93A'},
  {offset: 0.5, color: '#F5C605'},
  {offset: 1, color: '#E8B400'},
];

// ─── Layout (px on the 1024×500 canvas; sampled from the reference banner) ────
const TILE = {x: 76, y: 85, size: 330, radius: 74}; // squircle ≈ 0.2237·size
const TEXT_LEFT = 478;
const WORDMARK_LAYOUT = {targetWidth: 366, baseline: 219};
// The size every banner uses, unless a line is too long for the room on the
// right. Then all of that banner's lines get smaller together.
const TAGLINE_LAYOUT = {
  fontSize: 42,
  maxWidth: 490,
  baseline: 290,
  leading: 48,
};

// width scales linearly with font size, so one measurement gives the fit.
const fitFontSize = (font, text, targetWidth, probe = 100) =>
  (probe * targetWidth) / font.getMetrics(text, {fontSize: probe}).width;

function getTaglineSize(lines) {
  const fits = lines.map(line =>
    fitFontSize(FONT_REG, line, TAGLINE_LAYOUT.maxWidth),
  );
  return Math.min(TAGLINE_LAYOUT.fontSize, ...fits);
}

async function render(language, tagline) {
  // ── Icon tile: resize the app icon and clip it to a rounded squircle. ──
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE.size}" height="${TILE.size}"><rect width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" ry="${TILE.radius}" fill="#fff"/></svg>`,
  );
  const iconTile = await sharp(APP_ICON)
    .resize(TILE.size, TILE.size, {fit: 'cover'})
    .composite([{input: maskSvg, blend: 'dest-in'}])
    .png()
    .toBuffer();

  // ── Background gradient + the tile's soft drop shadow. ──
  const stops = GRADIENT.map(
    s => `<stop offset="${s.offset}" stop-color="${s.color}"/>`,
  ).join('');
  const baseSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient><filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="#5e4a00" flood-opacity="0.22"/></filter></defs><rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/><rect x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}" rx="${TILE.radius}" ry="${TILE.radius}" fill="#ffffff" filter="url(#shadow)"/></svg>`,
  );

  // ── Text → glyph paths (font-independent), white, left-aligned. ──
  const wordmarkSize = fitFontSize(
    FONT_BOLD,
    WORDMARK,
    WORDMARK_LAYOUT.targetWidth,
  );
  const taglineSize = getTaglineSize(tagline);
  const paths = [
    FONT_BOLD.getD(WORDMARK, {
      x: TEXT_LEFT,
      y: WORDMARK_LAYOUT.baseline,
      fontSize: wordmarkSize,
      anchor: 'left baseline',
    }),
    ...tagline.map((line, i) =>
      FONT_REG.getD(line, {
        x: TEXT_LEFT,
        y: TAGLINE_LAYOUT.baseline + i * TAGLINE_LAYOUT.leading,
        fontSize: taglineSize,
        anchor: 'left baseline',
      }),
    ),
  ];
  const pathTags = paths
    .map(d => `<path d="${d}" fill="${TEXT_COLOR}"/>`)
    .join('');
  const textSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">${pathTags}</svg>`,
  );

  const out = getOutputPath(language);
  mkdirSync(dirname(out), {recursive: true});
  await sharp(baseSvg)
    .composite([
      {input: iconTile, left: TILE.x, top: TILE.y},
      {input: textSvg, left: 0, top: 0},
    ])
    .png()
    .toFile(out);

  console.log(`Wrote ${out} (${WIDTH}×${HEIGHT})`);
}

async function main() {
  for (const [language, tagline] of Object.entries(TAGLINES)) {
    await render(language, tagline);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
