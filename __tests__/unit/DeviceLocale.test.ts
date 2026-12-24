import {getCountry, getLocales} from 'react-native-localize';
import {getDeviceCountryCode, getDeviceLocale} from '@libs/DeviceLocale';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

jest.mock('@libs/getPlatform', () => jest.fn(() => 'ios'));

const mockGetLocales = jest.mocked(getLocales);
const mockGetCountry = jest.mocked(getCountry);
const mockGetPlatform = jest.mocked(getPlatform);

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

  describe('in a browser', () => {
    const languages = Object.getOwnPropertyDescriptor(navigator, 'languages');

    function browse(...languageTags: string[]) {
      mockGetPlatform.mockReturnValue(CONST.PLATFORM.WEB);
      Object.defineProperty(navigator, 'languages', {
        value: languageTags,
        configurable: true,
      });
    }

    afterEach(() => {
      mockGetCountry.mockReturnValue('CZ');
      mockGetPlatform.mockReturnValue(CONST.PLATFORM.IOS);
      if (languages) {
        Object.defineProperty(navigator, 'languages', languages);
      } else {
        Reflect.deleteProperty(navigator, 'languages');
      }
    });

    it.each([
      ['CZ', ['cs']],
      ['SK', ['sk']],
      ['CZ', ['cs', 'sk', 'en-US', 'en']],
    ])(
      'is %s when the first language is %s, with no region',
      (country, tags) => {
        browse(...tags);
        mockGetCountry.mockReturnValue('US');
        expect(getDeviceCountryCode()).toBe(country);
      },
    );

    it.each([
      ['US', ['cs-US', 'cs']],
      ['GB', ['en-GB', 'cs']],
      ['US', ['en', 'cs']],
    ])("is the library's answer, %s, for %s", (country, tags) => {
      browse(...tags);
      mockGetCountry.mockReturnValue(country);
      expect(getDeviceCountryCode()).toBe(country);
    });
  });
});
