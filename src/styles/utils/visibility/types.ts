import type {ViewStyle} from 'react-native';

type VisibilityStyles = Record<'hidden', Pick<ViewStyle, 'visibility'>>;

export default VisibilityStyles;
