import {useNavigation} from '@react-navigation/native';

/**
 * Asks whether the screen this is used on is still the one in front. It's for
 * what a screen does once a request is answered. By then the user can be
 * anywhere, logging a drink for one, and going back or on from here would close
 * that. `false` as well once the screen itself is closed.
 *
 * Ask when the answer is in, not when the button is tapped.
 */
function useIsStillInFront(): () => boolean {
  const navigation = useNavigation();
  return () => navigation.isFocused();
}

export default useIsStillInFront;
