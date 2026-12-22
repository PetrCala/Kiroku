import type {ViewStyle} from 'react-native';
import type BaseModalProps from '@components/Modal/types';
import type {ThemeStyles} from '@styles/index';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type ModalType from '@src/types/utils/ModalType';
import type StyleUtilGenerator from './types';

function getCenteredModalStyles(
  styles: ThemeStyles,
  windowWidth: number,
  isSmallScreenWidth: boolean,
  isFullScreenWhenSmall = false,
): ViewStyle {
  const modalStyles = styles.centeredModalStyles(
    isSmallScreenWidth,
    isFullScreenWhenSmall,
  );

  return {
    borderWidth: modalStyles.borderWidth,
    width: isSmallScreenWidth
      ? '100%'
      : windowWidth - modalStyles.marginHorizontal * 2,
    // On web above the responsive breakpoint we render the app inside a centered
    // ~480px "phone frame" (web/index.html + index.web.js clamp `windowWidth` to
    // that frame). But `react-native-web`'s Modal portals to `document.body`,
    // outside the `#root` frame, so a `width: '100%'` container resolves against
    // the *real* browser window and the modal spills across the whole screen.
    // Cap it at the reported (frame-clamped) width so the modal's own
    // `alignItems: 'center'` centers it over the frame. This is a no-op on native
    // and on narrow web, where the reported width already equals the real
    // container width.
    maxWidth: windowWidth,
  };
}

type WindowDimensions = {
  windowWidth: number;
  windowHeight: number;
  isSmallScreenWidth: boolean;
};

type GetModalStyles = {
  modalStyle: ViewStyle;
  modalContainerStyle: ViewStyle;
  swipeDirection: BaseModalProps['swipeDirection'];
  animationIn: BaseModalProps['animationIn'];
  animationOut: BaseModalProps['animationOut'];
  hideBackdrop: boolean;
  shouldAddTopSafeAreaMargin: boolean;
  shouldAddBottomSafeAreaMargin: boolean;
  shouldAddBottomSafeAreaPadding: boolean;
  shouldAddTopSafeAreaPadding: boolean;
};

type GetModalStylesStyleUtil = {
  getModalStyles: (
    type: ModalType | undefined,
    windowDimensions: WindowDimensions,
    popoverAnchorPosition?: ViewStyle,
    innerContainerStyle?: ViewStyle,
    outerStyle?: ViewStyle,
  ) => GetModalStyles;
};

const createModalStyleUtils: StyleUtilGenerator<GetModalStylesStyleUtil> = ({
  theme,
  styles,
}) => ({
  getModalStyles: (
    type,
    windowDimensions,
    popoverAnchorPosition = {},
    innerContainerStyle = {},
    outerStyle = {},
  ): GetModalStyles => {
    const {windowWidth, isSmallScreenWidth} = windowDimensions;

    let modalStyle: GetModalStyles['modalStyle'] = {
      margin: 0,
      ...outerStyle,
    };

    let modalContainerStyle: GetModalStyles['modalContainerStyle'];
    let swipeDirection: GetModalStyles['swipeDirection'];
    let animationIn: GetModalStyles['animationIn'];
    let animationOut: GetModalStyles['animationOut'];
    let hideBackdrop = false;
    let shouldAddBottomSafeAreaMargin = false;
    let shouldAddTopSafeAreaMargin = false;
    let shouldAddBottomSafeAreaPadding = false;
    let shouldAddTopSafeAreaPadding = false;

    switch (type) {
      case CONST.MODAL.MODAL_TYPE.CONFIRM:
        // A confirm modal is one that has a visible backdrop
        // and can be dismissed by clicking outside of the modal.
        // Like CENTERED_SMALL it is content-sized (the native Container
        // excludes it from the flex1 fill), so it must center itself on both
        // axes — without justifyContent it pins to the top of the screen.
        modalStyle = {
          ...modalStyle,
          ...{
            alignItems: 'center',
            justifyContent: 'center',
          },
        };
        modalContainerStyle = {
          boxShadow: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',
          borderRadius: variables.componentBorderRadiusLarge,
          overflow: 'hidden',
          width: variables.sideBarWidth,
          // The inner animated container is full-width with no alignItems, so a
          // fixed-width card would pin to the left; center it explicitly.
          alignSelf: 'center',
        };

        // setting this to undefined we effectively disable the
        // ability to swipe our modal
        swipeDirection = undefined;
        animationIn = 'fadeIn';
        animationOut = 'fadeOut';
        break;
      case CONST.MODAL.MODAL_TYPE.CENTERED:
        // A centered modal is one that has a visible backdrop
        // and can be dismissed by clicking outside of the modal.
        // This modal should take up the entire visible area when
        // viewed on a smaller device (e.g. mobile or mobile web).
        modalStyle = {
          ...modalStyle,
          ...{
            alignItems: 'center',
          },
        };
        modalContainerStyle = {
          boxShadow: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',
          flex: 1,
          marginTop: isSmallScreenWidth ? 0 : 20,
          marginBottom: isSmallScreenWidth ? 0 : 20,
          borderRadius: isSmallScreenWidth
            ? 0
            : variables.componentBorderRadiusLarge,
          overflow: 'hidden',
          ...getCenteredModalStyles(styles, windowWidth, isSmallScreenWidth),
        };

        // Allow this modal to be dismissed with a swipe down or swipe right
        swipeDirection = ['down', 'right'];
        animationIn = isSmallScreenWidth ? 'slideInRight' : 'fadeIn';
        animationOut = isSmallScreenWidth ? 'slideOutRight' : 'fadeOut';
        shouldAddTopSafeAreaMargin = !isSmallScreenWidth;
        shouldAddBottomSafeAreaMargin = !isSmallScreenWidth;
        shouldAddTopSafeAreaPadding = isSmallScreenWidth;
        shouldAddBottomSafeAreaPadding = false;
        break;
      case CONST.MODAL.MODAL_TYPE.CENTERED_UNSWIPEABLE:
        // A centered modal that cannot be dismissed with a swipe.
        modalStyle = {
          ...modalStyle,
          ...{
            alignItems: 'center',
          },
        };
        modalContainerStyle = {
          boxShadow: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',
          flex: 1,
          marginTop: isSmallScreenWidth ? 0 : 20,
          marginBottom: isSmallScreenWidth ? 0 : 20,
          borderRadius: isSmallScreenWidth
            ? 0
            : variables.componentBorderRadiusLarge,
          overflow: 'hidden',
          ...getCenteredModalStyles(
            styles,
            windowWidth,
            isSmallScreenWidth,
            true,
          ),
        };
        swipeDirection = undefined;
        animationIn = isSmallScreenWidth ? 'slideInRight' : 'fadeIn';
        animationOut = isSmallScreenWidth ? 'slideOutRight' : 'fadeOut';
        shouldAddTopSafeAreaMargin = !isSmallScreenWidth;
        shouldAddBottomSafeAreaMargin = !isSmallScreenWidth;
        shouldAddTopSafeAreaPadding = isSmallScreenWidth;
        shouldAddBottomSafeAreaPadding = false;
        break;
      case CONST.MODAL.MODAL_TYPE.CENTERED_SMALL:
        // A centered modal that takes up the minimum possible screen space on all devices.
        // Unlike CENTERED it has no flex:1 container to fill the viewport, so it must
        // center itself on both axes (and the native Container excludes it from the flex1
        // fill, mirroring BOTTOM_DOCKED, so this justifyContent can take effect).
        modalStyle = {
          ...modalStyle,
          ...{
            alignItems: 'center',
            justifyContent: 'center',
          },
        };
        modalContainerStyle = {
          boxShadow: '0px 0px 5px 5px rgba(0, 0, 0, 0.1)',
          borderRadius: variables.componentBorderRadiusLarge,
          borderWidth: 0,
        };

        // Allow this modal to be dismissed with a swipe down or swipe right
        swipeDirection = ['down', 'right'];
        animationIn = 'fadeIn';
        animationOut = 'fadeOut';
        shouldAddTopSafeAreaMargin = false;
        shouldAddBottomSafeAreaMargin = false;
        shouldAddTopSafeAreaPadding = false;
        shouldAddBottomSafeAreaPadding = false;
        break;
      case CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED:
        modalStyle = {
          ...modalStyle,
          ...{
            alignItems: 'center',
            justifyContent: 'flex-end',
          },
        };
        modalContainerStyle = {
          width: '100%',
          // Cap at the reported (frame-clamped) width so the docked sheet stays
          // within the centered ~480px web "phone frame" instead of stretching
          // across the whole browser window (the modal is portaled to
          // `document.body`, outside `#root`). The `alignItems: 'center'` above
          // centers it over the frame. No-op on native and narrow web — see
          // `getCenteredModalStyles`.
          maxWidth: windowWidth,
          borderTopLeftRadius: variables.componentBorderRadiusLarge,
          borderTopRightRadius: variables.componentBorderRadiusLarge,
          paddingTop: variables.componentBorderRadiusLarge,
          justifyContent: 'center',
          overflow: 'hidden',
        };

        shouldAddBottomSafeAreaPadding = true;
        swipeDirection = undefined;
        animationIn = 'slideInUp';
        animationOut = 'slideOutDown';
        break;
      case CONST.MODAL.MODAL_TYPE.POPOVER:
        modalStyle = {
          ...modalStyle,
          ...popoverAnchorPosition,
          ...{
            position: 'absolute',
            alignItems: 'center',
            justifyContent: 'flex-end',
          },
        };
        modalContainerStyle = {
          borderRadius: variables.componentBorderRadiusLarge,
          borderWidth: 1,
          borderColor: theme.border,
          justifyContent: 'center',
          overflow: 'hidden',
          boxShadow: variables.popoverMenuShadow,
        };

        hideBackdrop = true;
        swipeDirection = undefined;
        animationIn = 'fadeIn';
        animationOut = 'fadeOut';
        break;
      case CONST.MODAL.MODAL_TYPE.RIGHT_DOCKED:
        modalStyle = {
          ...modalStyle,
          ...{
            marginLeft: isSmallScreenWidth
              ? 0
              : windowWidth - variables.sideBarWidth,
            width: isSmallScreenWidth ? '100%' : variables.sideBarWidth,
            flexDirection: 'row',
            justifyContent: 'flex-end',
          },
        };
        modalContainerStyle = {
          width: isSmallScreenWidth ? '100%' : variables.sideBarWidth,
          height: '100%',
          overflow: 'hidden',
        };

        animationIn = {
          from: {
            translateX: isSmallScreenWidth
              ? windowWidth
              : variables.sideBarWidth,
          },
          to: {
            translateX: 0,
          },
        };
        animationOut = {
          from: {
            translateX: 0,
          },
          to: {
            translateX: isSmallScreenWidth
              ? windowWidth
              : variables.sideBarWidth,
          },
        };
        hideBackdrop = true;
        swipeDirection = undefined;
        shouldAddBottomSafeAreaPadding = true;
        shouldAddTopSafeAreaPadding = true;
        break;
      default:
        modalStyle = {};
        modalContainerStyle = {};
        swipeDirection = 'down';
        animationIn = 'slideInUp';
        animationOut = 'slideOutDown';
    }

    modalContainerStyle = {...modalContainerStyle, ...innerContainerStyle};

    return {
      modalStyle,
      modalContainerStyle,
      swipeDirection,
      animationIn,
      animationOut,
      hideBackdrop,
      shouldAddTopSafeAreaMargin,
      shouldAddBottomSafeAreaMargin,
      shouldAddBottomSafeAreaPadding,
      shouldAddTopSafeAreaPadding,
    };
  },
});

export default createModalStyleUtils;
