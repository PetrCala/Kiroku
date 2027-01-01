/**
 * @jest-environment node
 */
import {getJoinLink, normalizeJoinCode} from '@libs/SessionJoinCode';
import CONST from '@src/CONST';

describe('normalizeJoinCode', () => {
  it('trims and uppercases a valid code', () => {
    expect(normalizeJoinCode('  k7qx2m ')).toBe('K7QX2M');
  });

  it('drops the spaces and dashes people type', () => {
    expect(normalizeJoinCode('k7q-x2m')).toBe('K7QX2M');
    expect(normalizeJoinCode('K7Q X2M')).toBe('K7QX2M');
    expect(normalizeJoinCode(' k7q - x2m ')).toBe('K7QX2M');
  });

  it.each([
    ['too short', 'K7QX2'],
    ['too long', 'K7QX2MP'],
    ['look-alike 0', 'K7QX20'],
    ['look-alike O', 'K7QX2O'],
    ['look-alike 1', 'K7QX21'],
    ['look-alike I', 'K7QX2I'],
    ['look-alike L', 'K7QX2L'],
    ['path characters', 'K7Q/2M'],
    ['empty', ''],
    ['only separators', ' - - '],
  ])('rejects %s', (_label, raw) => {
    expect(normalizeJoinCode(raw)).toBeUndefined();
  });

  it('rejects non-strings (a missing route param)', () => {
    expect(normalizeJoinCode(undefined)).toBeUndefined();
    expect(normalizeJoinCode(null)).toBeUndefined();
    expect(normalizeJoinCode(234567)).toBeUndefined();
  });

  it('accepts every symbol of the alphabet and nothing else', () => {
    const {JOIN_CODE_ALPHABET: alphabet, JOIN_CODE_LENGTH: length} =
      CONST.SHARED_SESSION;
    expect(alphabet).toHaveLength(31);
    for (const symbol of alphabet) {
      expect(normalizeJoinCode(symbol.repeat(length))).toBe(
        symbol.repeat(length),
      );
    }
    for (const symbol of '01ILO') {
      expect(alphabet).not.toContain(symbol);
    }
  });
});

describe('getJoinLink', () => {
  it('builds the app.kiroku.cz link the QR code encodes', () => {
    expect(getJoinLink('K7QX2M')).toBe('https://app.kiroku.cz/s/K7QX2M');
  });
});
