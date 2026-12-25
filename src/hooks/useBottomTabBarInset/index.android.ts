import useSafeAreaInsets from '@hooks/useSafeAreaInsets';

/**
 * From Android 15 on the app draws under the system's navigation bar, which
 * takes the taps there. So the tabs stay above it, and only the background of
 * the tab bar carries on below. On older versions the app ends above that bar,
 * and the inset is 0.
 */
function useBottomTabBarInset(): number {
  return useSafeAreaInsets().bottom;
}

export default useBottomTabBarInset;
