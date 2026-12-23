import {setDefaultOptions} from 'date-fns';
import type {Locale as DateFnsLocale} from 'date-fns';
import {cs} from 'date-fns/locale/cs';
import {enUS} from 'date-fns/locale/en-US';
import Onyx from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {LocaleListenerConnect} from './types';
import type BaseLocale from './types';

const DATE_FNS_LOCALES: Record<BaseLocale, DateFnsLocale> = {
  [CONST.LOCALES.EN]: enUS,
  [CONST.LOCALES.CS_CZ]: cs,
};

let preferredLocale: BaseLocale = CONST.LOCALES.DEFAULT;

/**
 * Adds event listener for changes to the locale. Callbacks are executed when the locale changes in Onyx.
 */
const connect: LocaleListenerConnect = (callbackAfterChange = () => {}) => {
  Onyx.connect({
    key: ONYXKEYS.NVP_PREFERRED_LOCALE,
    callback: val => {
      if (!val || val === preferredLocale) {
        return;
      }

      preferredLocale = val;
      // Without this, dates formatted with no explicit locale have English
      // month names until a calendar opens and sets the default.
      setDefaultOptions({locale: DATE_FNS_LOCALES[val]});
      callbackAfterChange(val);
    },
  });
};

function getPreferredLocale(): BaseLocale {
  return preferredLocale;
}

const BaseLocaleListener = {
  connect,
  getPreferredLocale,
};

export default BaseLocaleListener;
