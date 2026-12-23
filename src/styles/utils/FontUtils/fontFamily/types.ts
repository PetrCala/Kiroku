import type {TextStyle} from 'react-native';

type FontFamilyKey =
  'MONOSPACE' | 'EXP_NEUE' | 'EXP_NEUE_BOLD' | 'EXP_NEW_KANSAS_MEDIUM';

type FontFamily = {
  fontFamily: string;
  fontStyle: TextStyle['fontStyle'];
  fontWeight: TextStyle['fontWeight'];
};

type FontFamilyStyles = Record<FontFamilyKey, FontFamily>;

export default FontFamilyStyles;
