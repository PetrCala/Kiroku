import cs from '@src/languages/cs_cz';
import en from '@src/languages/en';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import type {GroupSessionErrorKind} from '@userActions/GroupSession';

const KINDS: GroupSessionErrorKind[] = [
  'not_found',
  'not_allowed',
  'full',
  'too_many_groups',
  'plus_limit',
  'not_sharing',
  'session_not_live',
  'leave_current_required',
  'leave_joined_required',
  'conflict',
  'profanity',
  'invalid',
  'rate_limited',
  'offline',
  'still_saving',
  'unknown',
];

/** The string at a path like `groups.error.full`. */
function read(language: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce(
      (value, key) => (value as Record<string, unknown> | undefined)?.[key],
      language,
    );
}

describe('getGroupErrorTextPath', () => {
  it.each(KINDS)('has a text in both languages for %s', kind => {
    const path = getGroupErrorTextPath(kind);
    [en, cs].forEach(language => {
      const text = read(language, path);
      expect(typeof text).toBe('string');
      expect(text).not.toBe('');
    });
  });

  it('lets a screen name what failed when the reason is not known', () => {
    const fallback = 'groups.invites.declineFailed';
    expect(getGroupErrorTextPath('unknown', fallback)).toBe(fallback);
    expect(getGroupErrorTextPath('full', fallback)).toBe('groups.error.full');
  });
});
