import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useWindowDimensions from '@hooks/useWindowDimensions';
import variables from '@styles/variables';

/**
 * How wide a session page is, which is how wide the photo on top of it is.
 *
 * On a phone that's the window. In a browser it is too: a wide window draws
 * the app in a phone-wide frame and reports the frame's width (`index.web.js`).
 * What's left is a wide native screen, where the page opens in the side pane.
 */
function useSessionPageWidth(): number {
  const {windowWidth} = useWindowDimensions();
  // The window's own width is the question: the page is in the side pane
  // either way, and the pane is as wide as the window only on a small one.
  // eslint-disable-next-line rulesdir/prefer-shouldUseNarrowLayout-instead-of-isSmallScreenWidth
  const {isSmallScreenWidth} = useResponsiveLayout();
  return isSmallScreenWidth ? windowWidth : variables.sideBarWidth;
}

export default useSessionPageWidth;
