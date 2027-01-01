/**
 * Holds every file in `src/libs/WhatsNew/notes` to the limits in
 * docs/whats-new.md, 5.2, and the files to the App Store notes. The checks are
 * functions so that the last block can show that each of them does object.
 */
import fs from 'fs';
import path from 'path';
import semver from 'semver';
import {RELEASE_NOTES} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import WHATS_NEW_ICONS from '@libs/WhatsNew/icons';
import CONST from '@src/CONST';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const NOTES_DIR = path.join(REPO_ROOT, 'src/libs/WhatsNew/notes');
const STORE_NOTES_DIR = path.join(REPO_ROOT, 'fastlane/appstore-release-notes');

const {FIRST_VERSION} = CONST.WHATS_NEW;
const HEADLINE_LIMIT = 140;
/** Four lines on the screen. */
const OPENING_HEADLINE_LIMIT = 100;
const ITEM_LIMIT = 110;
const MAX_ITEMS = 8;

const EN_OR_EM_DASH = /[\u2013\u2014]/;
const LANGUAGES = ['en', 'cs'] as const;

const files = fs.readdirSync(NOTES_DIR).filter(file => file !== 'index.ts');
const notesByFile = files.map(file => ({
  file,
  notes: jest.requireActual<{default: ReleaseNotes}>(path.join(NOTES_DIR, file))
    .default,
}));

const storeVersions = fs
  .readdirSync(STORE_NOTES_DIR, {withFileTypes: true})
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name);

/** The real day that a date like "2026-12-29" names. */
const isDay = (date: string) => {
  const time = Date.parse(`${date}T00:00:00Z`);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date
  );
};

/** What is wrong with one version's notes. */
function getProblems(notes: ReleaseNotes): string[] {
  const {version, date, opens, flag, headline, items} = notes;
  const problems: string[] = [];
  const check = (isFine: boolean, problem: string) => {
    if (!isFine) {
      problems.push(problem);
    }
  };
  const checkFlag = (name: string | undefined, where: string) =>
    check(
      name === undefined || Object.keys(CONST.FEATURES).includes(name),
      `${where}: no such flag`,
    );

  check(/^\d+\.\d+\.\d+$/.test(version), 'version: not x.y.z');
  check(isDay(date), 'date: not a day');
  checkFlag(flag, 'notes');
  check(items.length >= 1 && items.length <= MAX_ITEMS, 'items: not 1 to 8');

  LANGUAGES.forEach(language => {
    const limit = opens ? OPENING_HEADLINE_LIMIT : HEADLINE_LIMIT;
    const text = headline[language] ?? '';
    check(!!text.trim(), `headline ${language}: missing`);
    check([...text].length <= limit, `headline ${language}: too long`);
    check(!EN_OR_EM_DASH.test(text), `headline ${language}: dash`);
  });

  items.forEach((item, index) => {
    const line = `line ${index + 1}`;
    check(
      Object.keys(WHATS_NEW_ICONS).includes(item.icon),
      `${line}: no such icon`,
    );
    checkFlag(item.flag, line);
    LANGUAGES.forEach(language => {
      const text = item.text[language] ?? '';
      check(!!text.trim(), `${line} ${language}: missing`);
      check([...text].length <= ITEM_LIMIT, `${line} ${language}: too long`);
      check(!EN_OR_EM_DASH.test(text), `${line} ${language}: dash`);
      check(!text.trim().endsWith('.'), `${line} ${language}: full stop`);
    });
  });

  return problems;
}

/** The versions, from the first that counts, that only one of the two has. */
function getMismatches(notesVersions: string[], fromStore: string[]) {
  const counts = (version: string) => semver.gte(version, FIRST_VERSION);
  return {
    withoutNotesFile: fromStore.filter(
      version => counts(version) && !notesVersions.includes(version),
    ),
    withoutStoreNotes: notesVersions.filter(
      version => counts(version) && !fromStore.includes(version),
    ),
  };
}

describe('the notes files', () => {
  it('are found', () => {
    // A moved folder must fail loudly instead of passing with nothing to check.
    expect(files).toEqual(
      expect.arrayContaining(['1.0.5.ts', '1.0.6.ts', '1.0.7.ts']),
    );
    expect(storeVersions).toContain('1.0.7');
  });

  it.each(notesByFile)('$file keeps to the limits', ({notes}) => {
    expect(getProblems(notes)).toEqual([]);
  });

  it.each(notesByFile)('$file is named after its version', ({file, notes}) => {
    expect(file).toBe(`${notes.version}.ts`);
  });

  it('are all in the list, newest first', () => {
    expect(RELEASE_NOTES.map(({version}) => version)).toEqual(
      notesByFile.map(({notes}) => notes.version).sort(semver.rcompare),
    );
  });

  it('go with the App Store notes, one for one', () => {
    expect(
      getMismatches(
        RELEASE_NOTES.map(({version}) => version),
        storeVersions,
      ),
    ).toEqual({withoutNotesFile: [], withoutStoreNotes: []});
  });

  it('open nothing before the first version', () => {
    const early = RELEASE_NOTES.filter(({version}) =>
      semver.lt(version, FIRST_VERSION),
    );
    expect(early.map(({opens}) => opens)).toEqual(early.map(() => false));
  });
});

describe('the checks', () => {
  const text = {en: 'Good', cs: 'Dobré'};
  const item = {icon: 'beer', text} as const;
  const good: ReleaseNotes = {
    version: '1.0.8',
    date: '2027-01-15',
    opens: true,
    headline: text,
    items: [item],
  };
  const withText = (english: string, czech = 'Dobré') => ({
    items: [{...item, text: {en: english, cs: czech}}],
  });

  it('pass good notes, right up to the limits', () => {
    expect(getProblems(good)).toEqual([]);
    expect(
      getProblems({
        ...good,
        headline: {en: 'a'.repeat(100), cs: 'ž'.repeat(100)},
        items: Array.from({length: 8}, () => ({
          ...item,
          text: {en: 'a'.repeat(110), cs: 'ž'.repeat(110)},
        })),
      }),
    ).toEqual([]);
    expect(
      getProblems({
        ...good,
        opens: false,
        headline: {en: 'a'.repeat(140), cs: 'ž'.repeat(140)},
      }),
    ).toEqual([]);
  });

  // Cast, because the compiler refuses some of these before the test can.
  it.each([
    ['version: not x.y.z', {version: '1.0.8-3'}],
    ['date: not a day', {date: '2027-02-30'}],
    ['date: not a day', {date: '15 January 2027'}],
    ['notes: no such flag', {flag: 'NO_SUCH_FLAG'}],
    ['items: not 1 to 8', {items: []}],
    ['items: not 1 to 8', {items: Array.from({length: 9}, () => item)}],
    ['headline en: too long', {headline: {...text, en: 'a'.repeat(101)}}],
    [
      'headline cs: too long',
      {opens: false, headline: {...text, cs: 'a'.repeat(141)}},
    ],
    ['headline cs: missing', {headline: {en: 'Good'}}],
    ['headline en: dash', {headline: {...text, en: 'Good \u2014 very'}}],
    ['line 1: no such icon', {items: [{...item, icon: 'unicorn'}]}],
    ['line 1: no such flag', {items: [{...item, flag: 'NO_SUCH_FLAG'}]}],
    ['line 1 en: too long', withText('a'.repeat(111))],
    ['line 1 cs: too long', withText('Good', 'a'.repeat(111))],
    ['line 1 cs: missing', withText('Good', ' ')],
    ['line 1 cs: dash', withText('Good', '1\u20132')],
    ['line 1 en: full stop', withText('Good.')],
  ] as Array<[string, Partial<ReleaseNotes>]>)(
    'object: %s',
    (problem, broken) => {
      expect(getProblems({...good, ...broken})).toEqual([problem]);
    },
  );

  it('object to store notes without a file, and a file without store notes', () => {
    expect(getMismatches(['1.0.8'], ['1.0.8', '1.0.10'])).toEqual({
      withoutNotesFile: ['1.0.10'],
      withoutStoreNotes: [],
    });
    expect(getMismatches(['1.0.9', '1.0.8'], ['1.0.8'])).toEqual({
      withoutNotesFile: [],
      withoutStoreNotes: ['1.0.9'],
    });
  });

  it("don't ask either for versions before the first one", () => {
    expect(getMismatches(['1.0.6'], ['1.0.2'])).toEqual({
      withoutNotesFile: [],
      withoutStoreNotes: [],
    });
  });
});
