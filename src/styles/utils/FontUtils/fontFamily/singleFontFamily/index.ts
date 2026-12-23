// eslint-disable-next-line no-restricted-imports
import type FontFamilyStyles from '@styles/utils/FontUtils/fontFamily/types';
// eslint-disable-next-line no-restricted-imports
import fontWeight from '@styles/utils/FontUtils/fontWeight';

const fontFamily: FontFamilyStyles = {
  MONOSPACE: {
    fontFamily: 'Expensify Mono',
    fontStyle: 'normal',
    fontWeight: fontWeight.normal,
  },

  EXP_NEUE: {
    fontFamily: 'Expensify Neue',
    fontStyle: 'normal',
    fontWeight: fontWeight.normal,
  },
  EXP_NEUE_BOLD: {
    fontFamily: 'Expensify Neue',
    fontStyle: 'normal',
    fontWeight: fontWeight.bold,
  },

  EXP_NEW_KANSAS_MEDIUM: {
    fontFamily: 'Expensify New Kansas',
    fontStyle: 'normal',
    fontWeight: fontWeight.medium,
  },
};

export default fontFamily;
