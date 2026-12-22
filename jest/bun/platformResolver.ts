import fs from 'fs';
import path from 'path';

/**
 * Resolves files the way Jest's haste resolver does with `defaultPlatform: 'ios'`:
 * `.ios.*` wins over `.native.*`, which wins over the plain file, first for the
 * path itself and then for its `index`.
 */
const EXTENSIONS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.json'];
const PLATFORMS = ['.ios', '.native', ''];
const PLATFORM_FILE = /\.(ios|native)\.[a-z]+$/;

const directories = new Map<string, Map<string, boolean> | null>();
const resolved = new Map<string, string | undefined>();

/** File names in a directory, mapped to whether each one is a directory. */
function readDirectory(directory: string) {
  let entries = directories.get(directory);
  if (entries === undefined) {
    try {
      entries = new Map(
        fs.readdirSync(directory, {withFileTypes: true}).map(entry => [
          entry.name,
          // A symlink only ever stands for a folder here: a linked package.
          entry.isDirectory() || entry.isSymbolicLink(),
        ]),
      );
    } catch {
      entries = null;
    }
    directories.set(directory, entries);
  }
  return entries;
}

function findWithExtension(base: string): string | undefined {
  const entries = readDirectory(path.dirname(base));
  if (!entries) {
    return undefined;
  }
  const name = path.basename(base);
  for (const platform of PLATFORMS) {
    for (const extension of EXTENSIONS) {
      if (entries.get(`${name}${platform}${extension}`) === false) {
        return `${base}${platform}${extension}`;
      }
    }
  }
  return undefined;
}

/** The file an absolute path without an extension stands for, if there is one. */
function resolvePlatformFile(base: string): string | undefined {
  if (resolved.has(base)) {
    return resolved.get(base);
  }
  const isDirectory = readDirectory(path.dirname(base))?.get(
    path.basename(base),
  );
  let file: string | undefined = base;
  if (isDirectory !== false) {
    file =
      findWithExtension(base) ??
      (isDirectory ? findWithExtension(path.join(base, 'index')) : undefined);
  }
  resolved.set(base, file);
  return file;
}

function isPlatformFile(file: string): boolean {
  return PLATFORM_FILE.test(file);
}

export {isPlatformFile, resolvePlatformFile};
