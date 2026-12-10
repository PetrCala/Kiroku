import type {ValueOf} from 'type-fest';
import CONST from '@src/CONST';

type AppLocale = ValueOf<typeof CONST.LOCALES>;

/** Legal pages that kiroku-web publishes under each language folder. */
type LegalPage = 'terms' | 'privacy' | 'subscription-terms';

/**
 * kiroku-web serves one folder per language (`/cs/...`, `/en/...`). Czech users
 * get the Czech pages, and every other app locale falls back to English.
 */
const LEGAL_PAGE_LANGUAGE = {
  [CONST.LOCALES.EN]: 'en',
  [CONST.LOCALES.CS_CZ]: 'cs',
} as const satisfies Record<AppLocale, string>;

/**
 * Build the kiroku-web URL of a legal page for the given app locale.
 *
 * Unknown values fall back to the default locale, so a stale Onyx value can't
 * produce a URL that kiroku-web doesn't serve.
 */
function getLegalPageUrl(locale: AppLocale, page: LegalPage): string {
  const language =
    LEGAL_PAGE_LANGUAGE[locale] ?? LEGAL_PAGE_LANGUAGE[CONST.LOCALES.DEFAULT];
  return `${CONST.KIROKU_URL}/${language}/${page}`;
}

export default {getLegalPageUrl};
