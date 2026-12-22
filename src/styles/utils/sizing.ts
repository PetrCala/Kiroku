import type {ViewStyle} from 'react-native';

/**
 * Sizing utility styles with Bootstrap inspired naming.
 *
 * https://getbootstrap.com/docs/5.0/utilities/sizing/
 */
export default {
  h100: {
    height: '100%',
  },

  mnh100: {
    minHeight: '100%',
  },

  mnw2: {
    minWidth: 8,
  },

  mnw25: {
    minWidth: '25%',
  },

  mnw100: {
    minWidth: '100%',
  },

  w100: {
    width: '100%',
  },

  mw75: {
    maxWidth: '75%',
  },

  mw100: {
    maxWidth: '100%',
  },
  wAuto: {
    width: 'auto',
  },
} satisfies Record<string, ViewStyle>;
