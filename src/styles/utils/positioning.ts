import type {ViewStyle} from 'react-native';

/**
 * Positioning utilities for absolute-positioned components.
 * Everything is a multiple of 4 to coincide with the spacing utilities.
 */
export default {
  pRelative: {
    position: 'relative',
  },
  pAbsolute: {
    position: 'absolute',
  },
  /**
   * Web-only style.
   */
  pFixed: {
    // NOTE: asserting "position" to a valid type, because it isn't possible to augment "position".
    position: 'fixed' as ViewStyle['position'],
  },
  l0: {
    left: 0,
  },
  r0: {
    right: 0,
  },
} satisfies Record<string, ViewStyle>;
