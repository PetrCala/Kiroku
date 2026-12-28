#!/usr/bin/env node
/* eslint-disable no-console -- this is a CLI build script; stdout is its UI */
/**
 * Frame raw app captures into App Store-ready marketing screenshots.
 *
 * Composites your REAL app screenshots onto a branded background with a caption,
 * at the EXACT pixel sizes App Store Connect requires, plus a 1080x1920 Google
 * Play size (`play-phone`; `play.mjs screenshots` uploads it). Deterministic (sharp +
 * text-to-svg, the same stack as generate-icons.mjs): no headless browser, no
 * generative image model, so output is pixel-perfect and re-runnable.
 *
 * Usage:
 *   node scripts/frame-app-store-screenshots.mjs            # render everything
 *   node scripts/frame-app-store-screenshots.mjs --locale cs --device 6.9
 *   node scripts/frame-app-store-screenshots.mjs --device watch   # a whole kind
 *   node scripts/frame-app-store-screenshots.mjs --check    # report inputs only
 *   node scripts/frame-app-store-screenshots.mjs --stage    # + upload folders
 *
 * Input:  fastlane/store-screenshots/raw/<locale>/<shot.raw>   (you provide)
 * Output: fastlane/store-screenshots/framed/<locale>/<device>/NN_<name>.png
 *
 * `--stage` additionally writes fastlane/store-screenshots/upload/<locale>/, one
 * FLAT folder per locale holding exactly the sizes marked `upload` in the config
 * (the shape `asc.mjs shots --dir` wants). Never hand-assemble that folder:
 * the framed tree deliberately contains sizes that collide in App Store Connect
 * (see the `devices` comment in the config), and the collisions are only visible
 * hours later.
 *
 * Config: scripts/store-screenshots.config.mjs
 * Requires: sharp, text-to-svg (already in devDependencies).
 *
 * Apple Guideline 2.3.3: the capture content must match the shipped app. This
 * tool only adds marketing chrome (background + caption); it never fabricates
 * app UI.
 */

import sharp from 'sharp';
import TextToSVG from 'text-to-svg';
import {
  readFileSync,
  mkdirSync,
  existsSync,
  rmSync,
  readdirSync,
  copyFileSync,
} from 'fs';
import {join, dirname, parse} from 'path';
import {fileURLToPath} from 'url';
// eslint-disable-next-line import/extensions -- Node ESM requires the explicit extension
import config from './store-screenshots.config.mjs';

const {RAW_DIR, OUT_DIR, devices, locales, theme, shots} = config;

const scriptDir = dirname(fileURLToPath(import.meta.url));
const ROOT = join(scriptDir, '..');

// ─── CLI args ───────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = name => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) {
    return undefined;
  }
  // A following `--something` is the next flag, not this one's value, so a
  // bare `--stage --locale cs` stays a bare `--stage`.
  const value = args[i + 1];
  return value && !value.startsWith('--') ? value : true;
};
const onlyLocale = flag('locale');
const onlyDevice = flag('device');
const checkOnly = args.includes('--check');
// `--stage` takes an optional folder; bare `--stage` uses the default below.
const stageArg = flag('stage');
const shouldStage = stageArg !== undefined;
const stageDir =
  typeof stageArg === 'string' ? stageArg : 'fastlane/store-screenshots/upload';

const font = TextToSVG.loadSync(join(ROOT, theme.captionFont));

// ─── Helpers ────────────────────────────────────────────────────────────────
// Czech typography never ends a line on a one-letter preposition or
// conjunction ("cestě s / přáteli"), so these stick to the following word.
const STICKY_WORD = /^[ksvzouai]$/i;

// Where a sentence can take a breath: a second line reads best when it starts
// with one of these, or after a comma. Per language, because the Czech "a"
// ("and") is an article in English.
const CLAUSE_START = {
  'en-US': /^(and|so|at)$/i,
  cs: /^(a|ať)$/i,
};

/** Splits a caption into the pieces a line can be broken between. */
function toPieces(text) {
  const pieces = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const prev = pieces[pieces.length - 1];
    if (prev !== undefined && STICKY_WORD.test(prev.split(' ').pop())) {
      pieces[pieces.length - 1] = `${prev} ${word}`;
    } else {
      pieces.push(word);
    }
  }
  return pieces;
}

/**
 * Breaks a text that needs two lines: between two clauses where that leaves no
 * stub of a line, or else where the two lines come out most alike.
 */
function splitInTwo(text, widthOf, maxWidth, locale) {
  const pieces = toPieces(text);
  const splits = pieces
    .slice(1)
    .map((piece, i) => {
      const lines = [
        pieces.slice(0, i + 1).join(' '),
        pieces.slice(i + 1).join(' '),
      ];
      const widths = lines.map(widthOf);
      const isClause =
        pieces[i].endsWith(',') ||
        CLAUSE_START[locale]?.test(piece.split(' ')[0]) === true;
      return {
        lines,
        widest: Math.max(...widths),
        isBetweenClauses:
          isClause && Math.min(...widths) * 3 >= Math.max(...widths),
      };
    })
    .filter(split => split.widest <= maxWidth)
    .sort(
      (a, b) =>
        Number(b.isBetweenClauses) - Number(a.isBetweenClauses) ||
        a.widest - b.widest,
    );
  return splits.length > 0 ? splits[0].lines : undefined;
}

/**
 * Word-wrap using real font metrics, capped at `maxLines`: greedy, then the
 * last two lines are broken again so that a caption doesn't end on an orphan
 * ("add / up").
 */
function wrap(text, fontSize, maxWidth, locale, maxLines = 3) {
  const widthOf = t => font.getMetrics(t, {fontSize}).width;
  const lines = greedyWrap(toPieces(text), widthOf, maxWidth, text, maxLines);
  if (lines.length < 2) {
    return lines;
  }
  const lastTwo = lines.slice(-2);
  return [
    ...lines.slice(0, -2),
    ...(splitInTwo(lastTwo.join(' '), widthOf, maxWidth, locale) ?? lastTwo),
  ];
}

function greedyWrap(words, widthOf, maxWidth, text, maxLines) {
  const lines = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (widthOf(candidate) > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) {
        break;
      }
    } else {
      line = candidate;
    }
  }
  // Remaining words (incl. anything left when we hit maxLines) go on the last line.
  const used = lines.join(' ');
  const rest = text.slice(used.length).trim();
  if (rest) {
    lines.push(rest);
  }
  return lines.slice(0, maxLines);
}

function gradientSvg(w, h, stops) {
  if (stops.length === 1) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${stops[0]}"/></svg>`;
  }
  const offsets = stops
    .map(
      (c, i) =>
        `<stop offset="${(i / (stops.length - 1)) * 100}%" stop-color="${c}"/>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${offsets}</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
}

/**
 * Full-canvas SVG with the centered, wrapped caption baked as vector paths. The
 * text never goes into the markup, so it must not be escaped: an escaped
 * apostrophe would be drawn as the letters of "&apos;".
 */
function captionSvg(lines, w, h, fontSize, t) {
  const lineHeight = Math.round(fontSize * 1.22);
  const top = Math.round(h * t.captionTopRatio);
  const paths = lines
    .map((ln, i) => {
      const d = font.getD(ln, {
        x: w / 2,
        y: top + i * lineHeight,
        fontSize,
        anchor: 'center top',
      });
      return `<path d="${d}" fill="${t.captionColor}"/>`;
    })
    .join('');
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${paths}</svg>`,
    blockHeight: top + lines.length * lineHeight,
  };
}

function roundedMask(w, h, r) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" ry="${r}"/></svg>`,
  );
}

// ─── Render one (shot, locale, device) ──────────────────────────────────────
async function render(shot, index, locale, device) {
  const {width: W, height: H} = device;
  const rawPath = join(ROOT, RAW_DIR, locale, shot.raw);
  if (!existsSync(rawPath)) {
    return {status: 'missing', locale, device, raw: shot.raw};
  }

  // A device may override parts of the theme (the Play canvas is squatter).
  const t = {...theme, ...device.theme};
  const fontSize = Math.round(W * t.captionSizeRatio);
  const maxTextWidth = Math.round(W * t.captionMaxWidthRatio);
  const caption = shot.caption?.[locale] ?? shot.caption?.['en-US'] ?? '';
  const lines = caption ? wrap(caption, fontSize, maxTextWidth, locale) : [];
  const {svg: capSvg, blockHeight} = captionSvg(lines, W, H, fontSize, t);

  // Layout: caption block on top, screenshot fills the remaining area.
  const top = blockHeight + Math.round(H * t.gapRatio);
  const maxW = Math.round(W * t.screenshotMaxWidthRatio);
  const maxH = H - top - Math.round(H * t.bottomRatio);

  const rawBuf = readFileSync(rawPath);
  const meta = await sharp(rawBuf).metadata();
  const scale = Math.min(maxW / meta.width, maxH / meta.height);
  const sw = Math.max(1, Math.round(meta.width * scale));
  const sh = Math.max(1, Math.round(meta.height * scale));
  const radius = Math.round(sw * t.cornerRadiusRatio);

  const shotBuf = await sharp(rawBuf)
    .resize(sw, sh, {fit: 'fill'})
    .composite([{input: roundedMask(sw, sh, radius), blend: 'dest-in'}])
    .png()
    .toBuffer();

  const left = Math.round((W - sw) / 2);
  const out = await sharp(Buffer.from(gradientSvg(W, H, t.background)))
    .composite([
      {input: shotBuf, top, left},
      {input: Buffer.from(capSvg), top: 0, left: 0},
    ])
    .png()
    .toBuffer();

  // Verify exact dimensions before writing.
  const outMeta = await sharp(out).metadata();
  if (outMeta.width !== W || outMeta.height !== H) {
    throw new Error(
      `Output size ${outMeta.width}x${outMeta.height} != required ${W}x${H} for ${shot.raw}`,
    );
  }

  const outDir = join(ROOT, OUT_DIR, locale, device.id);
  mkdirSync(outDir, {recursive: true});
  const name = parse(shot.raw).name;
  const file = `${String(index + 1).padStart(2, '0')}_${name}.png`;
  await sharp(out).toFile(join(outDir, file));
  return {status: 'ok', locale, device, file};
}

// ─── Modes ──────────────────────────────────────────────────────────────────
function runCheck(targetLocales) {
  console.log('Raw-capture status:');
  let missing = 0;
  for (const locale of targetLocales) {
    for (const shot of shots) {
      const ok = existsSync(join(ROOT, RAW_DIR, locale, shot.raw));
      if (!ok) {
        missing += 1;
      }
      console.log(`  ${ok ? '✓' : '✗'} ${locale}/${shot.raw}`);
    }
  }
  console.log(
    missing
      ? `\n${missing} capture(s) missing. Drop them in ${RAW_DIR}/<locale>/`
      : '\nAll captures present.',
  );
}

async function runRender(targetLocales, targetDevices) {
  // Start each run from a clean output tree so deleted shots don't linger.
  for (const locale of targetLocales) {
    for (const device of targetDevices) {
      const dir = join(ROOT, OUT_DIR, locale, device.id);
      if (existsSync(dir)) {
        rmSync(dir, {recursive: true, force: true});
      }
    }
  }

  // Build the full task list up front, then render in parallel. A shot only
  // renders on a device whose `kind` matches (default 'phone' on both sides), so
  // the watch shot stays off the phones and vice versa. Numbering is per device
  // so each slot starts at 01.
  const tasks = [];
  for (const locale of targetLocales) {
    for (const device of targetDevices) {
      const deviceKind = device.kind ?? 'phone';
      shots
        .filter(shot => (shot.kind ?? 'phone') === deviceKind)
        .forEach((shot, index) => tasks.push({shot, index, locale, device}));
    }
  }
  const results = await Promise.all(
    tasks.map(t => render(t.shot, t.index, t.locale, t.device)),
  );

  let ok = 0;
  let missing = 0;
  for (const res of results) {
    if (res.status === 'ok') {
      ok += 1;
      console.log(`✓ ${res.locale}/${res.device.id}  ${res.file}`);
    } else {
      missing += 1;
      console.warn(`✗ missing capture: ${RAW_DIR}/${res.locale}/${res.raw}`);
    }
  }
  console.log(`\nDone. ${ok} framed, ${missing} skipped (missing captures).`);
  if (missing) {
    console.log(
      `Drop the missing raw captures in ${RAW_DIR}/<locale>/ and re-run.`,
    );
  }
}

/**
 * Staging always writes the COMPLETE upload set, so `--device` must not scope
 * it: each locale folder is wiped and renumbered, and a scoped run would
 * quietly leave a folder holding (say) only the watch shot. Checked before any
 * rendering happens, so the run fails in a second rather than after a minute.
 */
function assertStageable(targetDevices) {
  const staged = new Set(targetDevices.map(d => d.id));
  const dropped = devices.filter(d => d.upload && !staged.has(d.id));
  if (dropped.length) {
    throw new Error(
      `--stage needs every upload size rendered, but --device excluded ` +
        `${dropped.map(d => d.id).join(', ')}. Drop --device, or stage in a ` +
        `separate run.`,
    );
  }
}

/**
 * Collect the `upload` sizes for each locale into one flat folder, which is the
 * shape `asc.mjs shots --dir` reads (one locale, filename order, slot chosen
 * from each PNG's own pixel size). Numbering restarts per device in the framed
 * tree, so it is reassigned continuously here: the watch shot must not sort
 * ahead of the phone shots just because it is the first file in its own folder.
 */
function runStage(targetLocales) {
  const uploadDevices = devices.filter(d => d.upload);

  console.log(`\nStaging upload folders in ${stageDir}/`);
  for (const locale of targetLocales) {
    const dest = join(ROOT, stageDir, locale);
    if (existsSync(dest)) {
      rmSync(dest, {recursive: true, force: true});
    }
    mkdirSync(dest, {recursive: true});

    let n = 0;
    for (const device of uploadDevices) {
      const src = join(ROOT, OUT_DIR, locale, device.id);
      if (!existsSync(src)) {
        continue;
      }
      for (const file of readdirSync(src).sort()) {
        if (!file.endsWith('.png')) {
          continue;
        }
        n += 1;
        // Drop the per-device NN_ prefix, then renumber across devices.
        const base = file.replace(/^\d+_/, '');
        const name = `${String(n).padStart(2, '0')}_${base}`;
        copyFileSync(join(src, file), join(dest, name));
        console.log(`  ${locale}/${name}  (${device.id})`);
      }
    }
    if (!n) {
      console.warn(`  ${locale}: nothing staged (no framed output to copy)`);
    }
  }
  console.log(
    `\nUpload one locale at a time, e.g.\n` +
      `  node scripts/asc.mjs shots --app-id <id> --dir ${stageDir}/${targetLocales[0]} ` +
      `--locale ${targetLocales[0]} --replace`,
  );
}

// ─── Main ───────────────────────────────────────────────────────────────────
async function main() {
  const targetLocales = locales.filter(l => !onlyLocale || l === onlyLocale);
  // `--device` takes an id ('6.9', 'watch-368') or a whole kind ('phone',
  // 'watch'). Matching a kind matters because the watch is three sizes: the
  // documented `--device watch` used to match no id at all and render nothing,
  // silently, with exit 0.
  const targetDevices = devices.filter(
    d =>
      !onlyDevice || d.id === onlyDevice || (d.kind ?? 'phone') === onlyDevice,
  );
  if (onlyDevice && !targetDevices.length) {
    throw new Error(
      `--device ${onlyDevice} matched nothing. Ids: ` +
        `${devices.map(d => d.id).join(', ')}; kinds: ` +
        `${[...new Set(devices.map(d => d.kind ?? 'phone'))].join(', ')}`,
    );
  }
  if (onlyLocale && !targetLocales.length) {
    throw new Error(
      `--locale ${onlyLocale} matched nothing. Locales: ${locales.join(', ')}`,
    );
  }

  if (checkOnly) {
    runCheck(targetLocales);
    return;
  }
  if (shouldStage) {
    assertStageable(targetDevices);
  }
  await runRender(targetLocales, targetDevices);
  if (shouldStage) {
    runStage(targetLocales);
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
