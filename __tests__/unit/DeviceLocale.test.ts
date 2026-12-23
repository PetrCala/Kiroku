import {getCountry, getLocales} from 'react-native-localize';
import {getDeviceCountryCode, getDeviceLocale} from '@libs/DeviceLocale';
import CONST from '@src/CONST';

const mockGetLocales = jest.mocked(getLocales);
const mockGetCountry = jest.mocked(getCountry);

function speak(...languageCodes: string[]) {
  mockGetLocales.mockReturnValueOnce(
    languageCodes.map(languageCode => ({
      languageCode,
      countryCode: 'CZ',
      languageTag: `${languageCode}-CZ`,
      isRTL: false,
    })),
  );
}

function fail(): never {
  throw new Error('no native module');
}

describe('getDeviceLocale', () => {
  it("is the app's locale for the first language", () => {
    speak('cs', 'en');
    expect(getDeviceLocale()).toBe(CONST.LOCALES.CS_CZ);
    speak('en', 'cs');
    expect(getDeviceLocale()).toBe(CONST.LOCALES.EN);
    speak('CS');
    expect(getDeviceLocale()).toBe(CONST.LOCALES.CS_CZ);
  });

  it('is unknown for a language the app has no translation for', () => {
    speak('sk', 'cs', 'en');
    expect(getDeviceLocale()).toBeUndefined();
    speak('constructor');
    expect(getDeviceLocale()).toBeUndefined();
  });

  it('is unknown when the device names no language', () => {
    speak();
    expect(getDeviceLocale()).toBeUndefined();
  });

  it('is unknown when the device cannot be read', () => {
    mockGetLocales.mockImplementationOnce(fail);
    expect(getDeviceLocale()).toBeUndefined();
  });
});

describe('getDeviceCountryCode', () => {
  it('is the country in upper case', () => {
    mockGetCountry.mockReturnValueOnce('SK');
    expect(getDeviceCountryCode()).toBe('SK');
    mockGetCountry.mockReturnValueOnce('cz');
    expect(getDeviceCountryCode()).toBe('CZ');
  });

  it('is unknown when the device names none or cannot be read', () => {
    mockGetCountry.mockReturnValueOnce('');
    expect(getDeviceCountryCode()).toBeUndefined();
    mockGetCountry.mockImplementationOnce(fail);
    expect(getDeviceCountryCode()).toBeUndefined();
  });
});
