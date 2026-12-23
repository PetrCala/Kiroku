import {getCountry, getLocales} from 'react-native-localize';
import getPlatform from '@libs/getPlatform';
import Log from '@libs/Log';
import CONST from '@src/CONST';
import type {Locale} from '@src/types/onyx';

/**
 * What the device says about its user's language and country. Both are hints
 * for a better default, so whatever goes wrong while reading them (no native
 * module, a browser that reports no language) means "unknown", never an error.
 */

/** The app's locale for a language, by ISO 639-1 code. */
const LOCALE_BY_LANGUAGE = new Map<string, Locale>([
  ['cs', CONST.LOCALES.CS_CZ],
  ['en', CONST.LOCALES.EN],
]);

/**
 * The country of a language that is spoken in one, by language tag. Only for a
 * tag without a region: `cs-US` says where somebody is.
 */
const COUNTRY_BY_LANGUAGE_TAG = new Map<string, string>([
  ['cs', 'CZ'],
  ['sk', 'SK'],
]);

function readDevice<TValue>(read: () => TValue): TValue | undefined {
  try {
    return read();
  } catch (error) {
    Log.info('[DeviceLocale] Could not read the device settings', false, {
      error: String(error),
    });
    return undefined;
  }
}

/**
 * The app's locale for the device's first language, or `undefined` when the
 * app isn't translated into it. The languages after the first are ignored: a
 * Slovak device that also lists English says nothing about wanting either.
 */
function getDeviceLocale(): Locale | undefined {
  const language = readDevice(() => getLocales().at(0)?.languageCode);
  return language ? LOCALE_BY_LANGUAGE.get(language.toLowerCase()) : undefined;
}

/**
 * The country a browser's first language stands for when it names none itself.
 * The library would move on to the next language that does, and fall back to
 * `US`, so a Czech Firefox (`cs, sk, en-US, en`) would count as American.
 */
function getBrowserLanguageCountry(): string | undefined {
  if (getPlatform() !== CONST.PLATFORM.WEB) {
    return undefined;
  }
  const languageTag = navigator.languages.at(0)?.toLowerCase();
  return languageTag ? COUNTRY_BY_LANGUAGE_TAG.get(languageTag) : undefined;
}

/**
 * The device's country as an upper-case ISO 3166-1 alpha-2 code: the region
 * setting on a phone, and in a browser the country of its first language, else
 * the first language that names a country, and `US` when none does.
 */
function getDeviceCountryCode(): string | undefined {
  const countryCode = readDevice(
    () => getBrowserLanguageCountry() ?? getCountry(),
  );
  return countryCode ? countryCode.toUpperCase() : undefined;
}

export {getDeviceCountryCode, getDeviceLocale};
