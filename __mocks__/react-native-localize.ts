// Jest picks this up automatically for `react-native-localize` (it sits next to
// node_modules), so it has to export the module surface itself.

const getLocales = jest.fn(() => [
  {countryCode: 'GB', languageTag: 'en-GB', languageCode: 'en', isRTL: false},
  {countryCode: 'US', languageTag: 'en-US', languageCode: 'en', isRTL: false},
  {countryCode: 'CZ', languageTag: 'cs-CZ', languageCode: 'cs', isRTL: false},
]);

const getNumberFormatSettings = jest.fn(() => ({
  decimalSeparator: '.',
  groupingSeparator: ',',
}));

const getCalendar = jest.fn(() => 'gregorian');
const getCountry = jest.fn(() => 'CZ');
const getCurrencies = jest.fn(() => ['USD', 'EUR']);
const getTemperatureUnit = jest.fn(() => 'celsius');
const getTimeZone = jest.fn(() => 'Europe/Prague');
const uses24HourClock = jest.fn(() => true);
const usesMetricSystem = jest.fn(() => true);

export {
  getCalendar,
  getCountry,
  getCurrencies,
  getLocales,
  getNumberFormatSettings,
  getTemperatureUnit,
  getTimeZone,
  uses24HourClock,
  usesMetricSystem,
};
