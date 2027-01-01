/**
 * Which release notes open (docs/whats-new.md, 2 and 5.3) and which of their
 * lines show. The versions are made up, counting from `FIRST_VERSION`, 1.0.8.
 */
import type {FeatureFlag} from '@libs/FeatureFlags';
import {
  getLocalizedText,
  getNotesToOpen,
  getVisibleItems,
  RELEASE_NOTES,
} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import CONST from '@src/CONST';

const notesOf = (
  version: string,
  rest: Partial<ReleaseNotes> = {},
): ReleaseNotes => ({
  version,
  date: '2027-01-15',
  opens: true,
  headline: {en: 'News', cs: 'Novinky'},
  items: [],
  ...rest,
});

const big = notesOf;
const small = (version: string) => notesOf(version, {opens: false});

const allOn = () => true;
const allOff = () => false;
const allOnBut = (off: FeatureFlag) => (flag: FeatureFlag) => flag !== off;

/** The version whose screen opens, if any. */
const opened = (
  notes: ReleaseNotes[],
  appVersion: string,
  seenVersion?: string,
  isFlagOn: (flag: FeatureFlag) => boolean = allOn,
) =>
  getNotesToOpen({seenVersion, appVersion, isFlagOn, notes})?.version ??
  'nothing';

it('starts with 1.0.8', () => {
  expect(CONST.WHATS_NEW.FIRST_VERSION).toBe('1.0.8');
});

describe('getNotesToOpen', () => {
  describe('follows the table in the spec', () => {
    it('opens a big release after the update to it, once', () => {
      const notes = [big('1.0.9'), big('1.0.8')];
      expect(opened(notes, '1.0.9', '1.0.8')).toBe('1.0.9');
      expect(opened(notes, '1.0.9', '1.0.9')).toBe('nothing');
    });

    it('opens the newest big release that was skipped, and only that one', () => {
      const notes = [small('1.0.11'), big('1.0.10'), big('1.0.9')];
      expect(opened(notes, '1.0.11', '1.0.8')).toBe('1.0.10');
      expect(opened(notes, '1.0.11', '1.0.10')).toBe('nothing');
    });

    it('opens nothing for a release that is not big', () => {
      const notes = [small('1.0.9'), big('1.0.8')];
      expect(opened(notes, '1.0.9', '1.0.8')).toBe('nothing');
      expect(opened([small('1.0.8')], '1.0.8')).toBe('nothing');
    });

    it('opens nothing on the version an account was made on, but the next big one', () => {
      // The end of onboarding stores the version of the app.
      const notes = [big('1.0.9'), big('1.0.8')];
      expect(opened(notes, '1.0.8', '1.0.8')).toBe('nothing');
      expect(opened(notes, '1.0.9', '1.0.8')).toBe('1.0.9');
    });

    it('opens nothing the account has seen on another device or before a reinstall', () => {
      const notes = [big('1.0.9'), big('1.0.8')];
      expect(opened(notes, '1.0.9', '1.0.9')).toBe('nothing');
      // The other device had a newer version than this one.
      expect(opened(notes, '1.0.8', '1.0.9')).toBe('nothing');
    });

    it('waits for the main feature, unless newer notes took its place', () => {
      const waiting = big('1.0.8', {flag: 'NEW_STATISTICS'});
      const isOff = allOnBut('NEW_STATISTICS');
      expect(opened([waiting], '1.0.8', undefined, isOff)).toBe('nothing');
      expect(opened([waiting], '1.0.8', undefined, allOn)).toBe('1.0.8');

      const notes = [big('1.0.9'), waiting];
      expect(opened(notes, '1.0.9', undefined, isOff)).toBe('1.0.9');
      expect(opened(notes, '1.0.9', '1.0.9', allOn)).toBe('nothing');
    });

    it('opens the first version for an account from before the feature', () => {
      const notes = [big('1.0.8'), big('1.0.7'), big('1.0.6')];
      expect(opened(notes, '1.0.8')).toBe('1.0.8');
      expect(opened([small('1.0.8'), big('1.0.7')], '1.0.8')).toBe('nothing');
    });
  });

  it('never opens notes older than the first version, whatever was seen', () => {
    const notes = [big('1.0.7'), big('1.0.6')];
    expect(opened(notes, '1.0.7')).toBe('nothing');
    expect(opened(notes, '1.0.9')).toBe('nothing');
    expect(opened(notes, '1.0.9', '1.0.5')).toBe('nothing');
  });

  it('ignores the build number of the app', () => {
    expect(opened([big('1.0.8')], '1.0.8-3')).toBe('1.0.8');
    expect(opened([big('1.0.8')], '1.0.8-11', '1.0.8')).toBe('nothing');
    expect(opened([big('1.0.9')], '1.0.8-11')).toBe('nothing');
  });

  it('never offers notes newer than the app', () => {
    const notes = [big('1.1.0'), big('1.0.9'), big('1.0.8')];
    expect(opened(notes, '1.0.8')).toBe('1.0.8');
    expect(opened(notes, '1.0.9-2', '1.0.8')).toBe('1.0.9');
    expect(opened(notes, '1.0.9', '1.0.9')).toBe('nothing');
  });

  it('opens nothing where the version seen is higher than the app', () => {
    const notes = [big('1.1.0'), big('1.0.9'), big('1.0.8')];
    expect(opened(notes, '1.0.9', '1.1.0')).toBe('nothing');
    expect(opened(notes, '1.0.9', '1.0.10')).toBe('nothing');
  });

  it('compares versions as numbers', () => {
    const notes = [big('1.0.10'), big('1.0.9')];
    expect(opened(notes, '1.0.10', '1.0.9')).toBe('1.0.10');
    expect(opened(notes, '1.0.10', '1.0.10')).toBe('nothing');
    expect(opened(notes, '1.0.9', '1.0.8')).toBe('1.0.9');
  });

  it('takes the newest whatever the order', () => {
    const notes = [big('1.0.9'), big('1.0.10'), big('1.0.8')];
    expect(opened(notes, '1.0.10')).toBe('1.0.10');
  });

  it('opens an older big release while the newest waits for its feature, then the newest', () => {
    const notes = [big('1.0.10', {flag: 'NEW_STATISTICS'}), big('1.0.9')];
    const isOff = allOnBut('NEW_STATISTICS');

    expect(opened(notes, '1.0.10', '1.0.8', isOff)).toBe('1.0.9');
    // Seen now, and the feature is still off.
    expect(opened(notes, '1.0.10', '1.0.9', isOff)).toBe('nothing');
    // It comes on.
    expect(opened(notes, '1.0.10', '1.0.9', allOn)).toBe('1.0.10');
  });

  it("doesn't look at the flags of the lines", () => {
    const notes = big('1.0.8', {
      items: [{icon: 'star', flag: 'NEW_STATISTICS', text: {en: 'A', cs: 'B'}}],
    });
    expect(opened([notes], '1.0.8', undefined, allOff)).toBe('1.0.8');
  });

  it('opens nothing without a version of the app it can read', () => {
    expect(opened([big('1.0.8')], '')).toBe('nothing');
    expect(opened([big('1.0.8')], 'web')).toBe('nothing');
  });

  it('takes an unreadable version seen for none', () => {
    expect(opened([big('1.0.8')], '1.0.8', '')).toBe('1.0.8');
    expect(opened([big('1.0.8')], '1.0.8', 'web')).toBe('1.0.8');
  });

  it("goes by the app's own notes when none are given", () => {
    const appVersion = CONST.WHATS_NEW.FIRST_VERSION;
    const own = big(appVersion);
    const appNotes = RELEASE_NOTES as ReleaseNotes[];
    appNotes.unshift(own);
    const notes = getNotesToOpen({
      seenVersion: undefined,
      appVersion,
      isFlagOn: allOn,
    });
    appNotes.shift();
    expect(notes).toBe(own);
  });
});

describe('getVisibleItems', () => {
  const plain = {icon: 'beer', text: {en: 'One', cs: 'Jedna'}} as const;
  const flagged = {
    icon: 'star',
    flag: 'NEW_STATISTICS',
    text: {en: 'Two', cs: 'Dva'},
  } as const;
  const last = {icon: 'users', text: {en: 'Three', cs: 'Tři'}} as const;
  const notes = big('1.0.8', {items: [plain, flagged, last]});

  it('keeps every line while the features are on, in order', () => {
    expect(getVisibleItems(notes, allOn)).toEqual([plain, flagged, last]);
  });

  it('leaves out a line whose feature is off', () => {
    expect(getVisibleItems(notes, allOnBut('NEW_STATISTICS'))).toEqual([
      plain,
      last,
    ]);
  });
});

describe('getLocalizedText', () => {
  const text = {en: 'News', cs: 'Novinky'};

  it("gives the text in the app's language", () => {
    expect(getLocalizedText(text, CONST.LOCALES.EN)).toBe('News');
    expect(getLocalizedText(text, CONST.LOCALES.CS_CZ)).toBe('Novinky');
  });

  it('gives English while the language is unknown', () => {
    expect(getLocalizedText(text, undefined)).toBe('News');
  });
});
