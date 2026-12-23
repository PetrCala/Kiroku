import type {ViewStyle} from 'react-native';

/**
 * Flex layout utility styles with Bootstrap inspired naming.
 *
 * https://getbootstrap.com/docs/5.0/utilities/flex/
 */
export default {
  flex1: {
    flex: 1,
  },

  flexRow: {
    flexDirection: 'row',
  },

  flexRowReverse: {
    flexDirection: 'row-reverse',
  },

  flexColumn: {
    flexDirection: 'column',
  },
  justifyContentCenter: {
    justifyContent: 'center',
  },

  justifyContentStart: {
    justifyContent: 'flex-start',
  },

  justifyContentEnd: {
    justifyContent: 'flex-end',
  },

  justifyContentBetween: {
    justifyContent: 'space-between',
  },

  alignSelfStretch: {
    alignSelf: 'stretch',
  },

  alignSelfCenter: {
    alignSelf: 'center',
  },

  alignSelfStart: {
    alignSelf: 'flex-start',
  },

  alignSelfEnd: {
    alignSelf: 'flex-end',
  },

  alignItemsStart: {
    alignItems: 'flex-start',
  },

  alignItemsCenter: {
    alignItems: 'center',
  },

  alignItemsEnd: {
    alignItems: 'flex-end',
  },

  alignItemsBaseline: {
    alignItems: 'baseline',
  },

  alignItemsStretch: {
    alignItems: 'stretch',
  },

  flexWrap: {
    flexWrap: 'wrap',
  },

  flexGrow0: {
    flexGrow: 0,
  },

  flexGrow1: {
    flexGrow: 1,
  },

  flexGrow2: {
    flexGrow: 2,
  },

  flexShrink1: {
    flexShrink: 1,
  },

  flexShrink0: {
    flexShrink: 0,
  },
} satisfies Record<string, ViewStyle>;
