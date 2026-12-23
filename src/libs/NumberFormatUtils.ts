import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import LocaleUtils from './LocaleUtils';

function format(
  locale: ValueOf<typeof CONST.LOCALES>,
  number: number,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(
    LocaleUtils.getIntlLocale(locale),
    options,
  ).format(number);
}

// eslint-disable-next-line import/prefer-default-export
export {format};
