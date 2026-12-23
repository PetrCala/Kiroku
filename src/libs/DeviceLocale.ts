import {getCountry, getLocales} from 'react-native-localize';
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
 * The device's country as an upper-case ISO 3166-1 alpha-2 code: the region
 * setting on a phone, on the web the first language that names a country, and
 * `US` when none does.
 */
function getDeviceCountryCode(): string | undefined {
  const countryCode = readDevice(() => getCountry());
  return countryCode ? countryCode.toUpperCase() : undefined;
}

export {getDeviceCountryCode, getDeviceLocale};
