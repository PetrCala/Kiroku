/**
 * @jest-environment node
 */
import {transformSync} from '@babel/core';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import StringUtils from '@libs/StringUtils';
import CONST from '@src/CONST';

const ROOT = path.resolve(__dirname, '../..');
const FILE = path.join(ROOT, 'src/libs/StringUtils.ts');

type CompiledModule<T> = {default: T};

/** Compiles a source the way Metro does for a phone, and runs the result. */
function loadNativeBuild<T>(
  platform: 'ios' | 'android',
  filename: string,
  source: string,
  constModule?: unknown,
): CompiledModule<T> {
  const code = transformSync(source, {
    filename,
    cwd: ROOT,
    root: ROOT,
    // `babel.config.js` and the Expo preset read these.
    caller: {
      name: 'metro',
      bundler: 'metro',
      platform,
      engine: 'hermes',
      isDev: false,
      supportsStaticESM: false,
    } as {name: string},
  })?.code;
  const compiled = {exports: {} as CompiledModule<T>};
  const run = vm.runInThisContext(
    `(function (require, module, exports) {${code}\n})`,
  ) as (...args: unknown[]) => void;
  run(
    (id: string) =>
      id === '../CONST'
        ? constModule
        : jest.requireActual<Record<string, unknown>>(id),
    compiled,
    compiled.exports,
  );
  return compiled.exports;
}

/**
 * The phone builds compile the `u` flag out of every regex, which changes what
 * some of them match. The tests run the source as it is, so they can't see it.
 */
function loadNativeStringUtils(
  platform: 'ios' | 'android',
): typeof StringUtils {
  const {INVISIBLE_CHARACTERS_GROUPS, OTHER_INVISIBLE_CHARACTERS} = CONST.REGEX;
  const constModule = loadNativeBuild(
    platform,
    path.join(ROOT, 'src/CONST.ts'),
    `export default {REGEX: {
      INVISIBLE_CHARACTERS_GROUPS: ${String(INVISIBLE_CHARACTERS_GROUPS)},
      OTHER_INVISIBLE_CHARACTERS: ${String(OTHER_INVISIBLE_CHARACTERS)},
    }};`,
  );
  return loadNativeBuild<typeof StringUtils>(
    platform,
    FILE,
    fs.readFileSync(FILE, 'utf8'),
    constModule,
  ).default;
}

describe.each([
  ['source', () => StringUtils],
  ['iOS build', () => loadNativeStringUtils('ios')],
  ['Android build', () => loadNativeStringUtils('android')],
])('StringUtils, %s', (_build, load) => {
  let utils: typeof StringUtils;
  beforeAll(() => {
    utils = load();
  });

  describe('removeInvisibleCharacters', () => {
    it.each([
      ['a beer', 'Pivo 🍺'],
      ['nothing but an emoji', '🍻'],
      ['a skin tone', 'Na zdraví 👍🏽'],
      ['a flag', '🇨🇿'],
      ['a joined family', '👨‍👩‍👧'],
      ['a flag made of tags', '🏴󠁧󠁢󠁥󠁮󠁧󠁿'],
      ['a keycap', '1️⃣'],
      ['a letter outside the basic plane', '𠮷野家'],
    ])('keeps %s', (_name, value) => {
      expect(utils.removeInvisibleCharacters(value)).toBe(value);
    });

    it('keeps non-breaking spaces between words', () => {
      expect(utils.removeInvisibleCharacters('v\u00A0baru')).toBe(
        'v\u00A0baru',
      );
    });

    it('keeps line breaks', () => {
      expect(utils.removeInvisibleCharacters('Pivo 🍺\n\nVíno 🍷')).toBe(
        'Pivo 🍺\n\nVíno 🍷',
      );
    });

    it('keeps accents and other scripts', () => {
      expect(utils.removeInvisibleCharacters('Žluťoučký kůň 日本酒')).toBe(
        'Žluťoučký kůň 日本酒',
      );
    });

    it.each([
      ['a zero-width space', 'pi\u200Bvo'],
      ['a word joiner', 'pi\u2060vo'],
      ['a control character', 'pi\u0000vo'],
      ['a tab', 'pi\tvo'],
      ['a direction mark', 'pi\u200Evo'],
      ['a private use character', 'pi\uE000vo'],
      ['an unassigned character', 'pi\u0378vo'],
      ['a line separator', 'pi\u2028vo'],
      ['the first half of an emoji', 'pi\uD83Cvo'],
      ['the second half of an emoji', 'pi\uDF7Avo'],
    ])('removes %s', (_name, value) => {
      expect(utils.removeInvisibleCharacters(value)).toBe('pivo');
    });

    it('removes a stray half next to an emoji without breaking the emoji', () => {
      expect(utils.removeInvisibleCharacters('🍺\uDF7A')).toBe('🍺');
      expect(utils.removeInvisibleCharacters('\uD83C🍺')).toBe('🍺');
    });

    it.each([
      ['a Hangul filler', '\u3164'],
      ['a Hangul lead filler', '\u115F'],
      ['a Hangul vowel filler', '\u1160'],
      ['a halfwidth Hangul filler', '\uFFA0'],
      ['a blank Braille pattern', '\u2800'],
    ])('leaves nothing of a text that is only %s', (_name, value) => {
      expect(utils.removeInvisibleCharacters(` ${value}${value} `)).toBe('');
      expect(utils.removeInvisibleCharacters(`pivo${value}`)).toBe(
        `pivo${value}`,
      );
    });

    it('trims spaces around the text', () => {
      expect(utils.removeInvisibleCharacters(' \u00A0pivo 🍺\u00A0\n')).toBe(
        'pivo 🍺',
      );
    });

    it('returns an empty string when nothing visible is left', () => {
      expect(utils.removeInvisibleCharacters('')).toBe('');
      expect(utils.removeInvisibleCharacters(' \u00A0\u200B\n')).toBe('');
      expect(utils.removeInvisibleCharacters('\u200D')).toBe('');
    });
  });

  describe('isEmptyString', () => {
    it('counts an emoji as text', () => {
      expect(utils.isEmptyString('🍻')).toBe(false);
    });

    it('is true for spaces and invisible characters', () => {
      expect(utils.isEmptyString(' \u00A0\u200B\u3164')).toBe(true);
      expect(utils.isEmptyString('\uD83C')).toBe(true);
    });
  });
});
