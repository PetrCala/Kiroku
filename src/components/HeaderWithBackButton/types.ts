import type {ReactNode} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import type {AnchorPosition} from '@src/styles';
import type ChildrenProps from '@src/types/utils/ChildrenProps';

type HeaderWithBackButtonProps = Partial<ChildrenProps> & {
  /** Title of the Header. A node renders as given, for a caller that needs
   *  its own line limit or test id on the title. */
  title?: ReactNode;

  /** Subtitle of the header */
  subtitle?: ReactNode;

  /** Method to trigger when pressing close button of the header */
  onCloseButtonPress?: () => void;

  /** Method to trigger when pressing back button of the header */
  onBackButtonPress?: () => void;

  /** Whether we should show a border on the bottom of the Header */
  shouldShowBorderBottom?: boolean;

  /** Whether we should show a more options (threedots) button */
  shouldShowThreeDotsButton?: boolean;

  /** Whether we should set modal visibility when three dot menu opens */
  shouldSetModalVisibility?: boolean;

  /** List of menu items for more(three dots) menu */
  threeDotsMenuItems?: PopoverMenuItem[];

  /** The anchor position of the menu */
  threeDotsAnchorPosition?: AnchorPosition;

  /** Whether we should show a close button */
  shouldShowCloseButton?: boolean;

  /** Whether we should show a back button */
  shouldShowBackButton?: boolean;

  /** Align the title to the start (next to the back button) instead of the
   *  default end alignment. */
  shouldAlignTitleStart?: boolean;

  /** The fill color for the icon. Can be hex, rgb, rgba, or valid react-native named color such as 'red' or 'blue'. */
  iconFill?: string;

  /** A custom React component to render on the right hand side */
  customRightButton?: ReactNode;

  /** Additional styles to add to the component */
  style?: StyleProp<ViewStyle>;

  /** Render the header bar as an iOS 26 liquid-glass material instead of the
   *  inherited opaque surface (no-op without Liquid Glass support). The effect
   *  reads strongest on screens where the header overlays scrollable content. */
  shouldUseGlassBackground?: boolean;
};

export default HeaderWithBackButtonProps;
