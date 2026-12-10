import LegalUrlUtils from '@libs/LegalUrlUtils';
import CONST from '@src/CONST';

const PAGES = ['terms', 'privacy', 'subscription-terms'] as const;

describe('LegalUrlUtils.getLegalPageUrl', () => {
  it.each(PAGES)('serves the Czech %s page for the cs_cz locale', page => {
    expect(LegalUrlUtils.getLegalPageUrl(CONST.LOCALES.CS_CZ, page)).toBe(
      `${CONST.KIROKU_URL}/cs/${page}`,
    );
  });

  it.each(PAGES)('serves the English %s page for the en locale', page => {
    expect(LegalUrlUtils.getLegalPageUrl(CONST.LOCALES.EN, page)).toBe(
      `${CONST.KIROKU_URL}/en/${page}`,
    );
  });

  it.each(PAGES)(
    'falls back to the English %s page for an unknown locale',
    page => {
      const unknownLocale = 'de' as unknown as typeof CONST.LOCALES.EN;
      expect(LegalUrlUtils.getLegalPageUrl(unknownLocale, page)).toBe(
        `${CONST.KIROKU_URL}/en/${page}`,
      );
    },
  );
});
