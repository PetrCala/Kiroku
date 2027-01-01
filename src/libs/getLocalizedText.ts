import CONST from '@src/CONST';
import type Locale from '@src/types/onyx/Locale';

/**
 * Copy that carries its own translations instead of sitting in `src/languages`:
 * the release notes and the announcements from the server.
 */
type LocalizedText = {
  en: string;
  cs: string;
};

/** The text in the app's language, English where there's none. */
function getLocalizedText(
  text: LocalizedText,
  locale: Locale | undefined,
): string;
function getLocalizedText(
  text: Partial<LocalizedText> | undefined,
  locale: Locale | undefined,
): string | undefined;
function getLocalizedText(
  text: Partial<LocalizedText> | undefined,
  locale: Locale | undefined,
): string | undefined {
  return text?.[locale === CONST.LOCALES.CS_CZ ? 'cs' : 'en'] ?? text?.en;
}

export default getLocalizedText;
export type {LocalizedText};
