/**
 * Where the reduced copy lives: a fresh folder in the system's temporary
 * folder that only this user can open. Never inside a git work tree, because
 * the app's repository is public.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PREFIX = 'kiroku-product-analysis-';
const MARKER = '.kiroku-product-analysis';
const DATA = 'reduced.json';
const TOOL = 'kiroku-product-analysis';
/** Goes up when the reduced copy changes shape, so an old one isn't misread. */
const FORMAT = 3;

/** Whether `dir` or any folder above it is a git work tree. */
function insideGit(dir) {
  let at = fs.realpathSync(dir);
  for (;;) {
    if (fs.existsSync(path.join(at, '.git'))) {
      return true;
    }
    const up = path.dirname(at);
    if (up === at) {
      return false;
    }
    at = up;
  }
}

/** Throws when the reduced copy may not be written under `base`. */
function assertOutsideGit(base = os.tmpdir()) {
  if (insideGit(base)) {
    throw new Error(
      `Refused: ${base} is inside a git work tree. Point TMPDIR somewhere else.`,
    );
  }
}

/** Writes the reduced copy to a new private folder and returns the folder. */
function save(data, base = os.tmpdir()) {
  assertOutsideGit(base);
  const before = process.umask(0o077);
  try {
    const dir = fs.mkdtempSync(path.join(base, PREFIX));
    const write = (name, value) =>
      fs.writeFileSync(path.join(dir, name), JSON.stringify(value), {
        mode: 0o600,
        flag: 'wx',
      });
    write(MARKER, {
      tool: TOOL,
      format: FORMAT,
      env: data.env,
      readAt: data.readAt,
    });
    write(DATA, data);
    return dir;
  } finally {
    process.umask(before);
  }
}

/** The marker of a folder this tool made, or null for any other path. */
function readMarker(dir) {
  try {
    // lstat: a link to somewhere else isn't a folder this tool made.
    if (
      !path.basename(dir).startsWith(PREFIX) ||
      !fs.lstatSync(dir).isDirectory() ||
      !fs.lstatSync(path.join(dir, MARKER)).isFile()
    ) {
      return null;
    }
    const marker = JSON.parse(fs.readFileSync(path.join(dir, MARKER), 'utf8'));
    return marker?.tool === TOOL ? marker : null;
  } catch {
    return null;
  }
}

/** Every folder this tool made under `base`, newest first. */
function list(base = os.tmpdir()) {
  return fs
    .readdirSync(base)
    .filter(name => name.startsWith(PREFIX))
    .map(name => path.join(base, name))
    .map(dir => ({dir, marker: readMarker(dir)}))
    .filter(({marker}) => marker)
    .sort((a, b) => b.marker.readAt - a.marker.readAt);
}

/** The reduced copy in `dir`, or the newest one of `env`. */
function load({env, dir: asked, base = os.tmpdir()}) {
  const dir = asked && path.resolve(asked);
  const found = dir
    ? {dir, marker: readMarker(dir)}
    : list(base).find(({marker}) => marker.env === env);
  if (!found?.marker) {
    throw new Error(
      dir
        ? `${dir} is not a folder made by \`pull\`.`
        : `Nothing pulled from ${env} yet. Run \`node scripts/product-analysis.mjs pull --env ${env}\`.`,
    );
  }
  if (found.marker.format !== FORMAT || found.marker.env !== env) {
    throw new Error(
      `${found.dir} holds ${found.marker.env} data in format ${found.marker.format}. Run \`pull --env ${env}\` again.`,
    );
  }
  return {
    dir: found.dir,
    data: JSON.parse(fs.readFileSync(path.join(found.dir, DATA), 'utf8')),
  };
}

/**
 * Deletes the folders this tool made, or only `dir`. File by file: a folder
 * that holds anything else stays, and is reported.
 */
function clean({dir: asked, base = os.tmpdir()} = {}) {
  // Written as "link/", a link is followed before anybody can see that it's one.
  const dir = asked && path.resolve(asked);
  if (dir && !readMarker(dir)) {
    throw new Error(`Refused: ${dir} was not made by this tool.`);
  }
  const deleted = [];
  const kept = [];
  for (const target of dir ? [dir] : list(base).map(found => found.dir)) {
    const others = fs
      .readdirSync(target)
      .filter(name => name !== MARKER && name !== DATA);
    fs.rmSync(path.join(target, DATA), {force: true});
    if (others.length) {
      kept.push(target);
    } else {
      fs.rmSync(path.join(target, MARKER));
      fs.rmdirSync(target);
      deleted.push(target);
    }
  }
  return {deleted, kept};
}

export {DATA, FORMAT, MARKER, assertOutsideGit, clean, list, load, save};
