/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test sets the language directly, the way a cold start reads it from storage */

/**
 * Dates formatted without an explicit locale have to follow the app language
 * from the moment it's known, not from the first calendar that opens.
 */
import Onyx from 'react-native-onyx';
import DateUtils from '@libs/DateUtils';
// Follows the language, as in the app, where the locale provider loads it.
import '@libs/Localize';
import bucketToTitle from '@screens/Statistics/drilldown/bucketToTitle';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Locale} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const CHRISTMAS = Date.UTC(2026, 11, 24, 12);

async function setLanguage(locale: Locale) {
  await Onyx.set(ONYXKEYS.NVP_PREFERRED_LOCALE, locale);
  await new Promise<void>(resolve => {
    setTimeout(resolve, 0);
  });
}

function getSessionDay(): string {
  return DateUtils.getLocalizedDay(
    CHRISTMAS,
    'Europe/London',
    CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT,
  );
}

function getMonthTitle(): string {
  return bucketToTitle(
    {kind: 'month', month: '2026-12'},
    ((_key: string, {label}: {label: string}) => label) as Parameters<
      typeof bucketToTitle
    >[1],
  );
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

describe('month names and the app language', () => {
  it('are English until a language is known', () => {
    expect(getSessionDay()).toBe('Dec 24, 2026');
  });

  it('are Czech as soon as the app is in Czech', async () => {
    await setLanguage(CONST.LOCALES.CS_CZ);
    expect(getSessionDay()).toBe('pro 24, 2026');
    expect(getMonthTitle()).toBe('prosince 2026');
  });

  it('are English again after switching back', async () => {
    await setLanguage(CONST.LOCALES.CS_CZ);
    await setLanguage(CONST.LOCALES.EN);
    expect(getSessionDay()).toBe('Dec 24, 2026');
    expect(getMonthTitle()).toBe('December 2026');
  });
});
