import {useLayoutEffect, useRef} from 'react';
import FriendsOpenMetrics from '@libs/FriendsOpenMetrics';

/** What the hook needs of the Friends screen's navigation prop. */
type FriendsScreenNavigation = {
  isFocused: () => boolean;
  addListener: (type: 'blur', listener: () => void) => () => void;
};

/**
 * Times the opens of the Friends tab that no tap on the tab bar began: a launch
 * or an arrival from a friend request notification (it carries a `tab` param)
 * or a deep link. A tap starts the `friends_open` trace in the tab bar, and
 * `start` ignores a second call while one runs, so the focus a tap causes
 * does not start another.
 *
 * An open starts only when the screen mounts focused, or when a `tab` param is
 * set. Coming back from a screen pushed over the tab (a friend's profile, for
 * example) is not an open, and neither is the param being cleared when the
 * reader switches tabs. An arrival that asks for another tab of the screen than
 * the friend list never shows the list, so it is not timed.
 *
 * Leaving the tab ends the open, so it is recorded with what it had. Starts in
 * a layout effect, before the passive effects of the screen's children, which
 * stamp the marks.
 */
function useFriendsOpenOnArrival(
  navigation: FriendsScreenNavigation,
  requestedTab: string | undefined,
) {
  const hasMountedRef = useRef(false);

  useLayoutEffect(() => {
    const removeBlurListener = navigation.addListener('blur', () => {
      FriendsOpenMetrics.end();
    });
    return () => {
      removeBlurListener();
      FriendsOpenMetrics.end();
    };
  }, [navigation]);

  useLayoutEffect(() => {
    const isMount = !hasMountedRef.current;
    hasMountedRef.current = true;
    if (!isMount && !requestedTab) {
      return;
    }
    if (requestedTab && requestedTab !== 'friendList') {
      return;
    }
    if (!navigation.isFocused()) {
      return;
    }
    FriendsOpenMetrics.start(requestedTab ? 'notification' : 'deeplink');
  }, [navigation, requestedTab]);
}

export default useFriendsOpenOnArrival;
