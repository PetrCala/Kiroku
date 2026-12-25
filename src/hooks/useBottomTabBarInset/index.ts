/**
 * How far the bottom tab bar reaches below its tabs, under the system's own bar.
 * Nothing on iOS and web, on purpose: there the bar is a flat
 * `variables.bottomTabHeight`, down to the edge of the screen.
 */
function useBottomTabBarInset(): number {
  return 0;
}

export default useBottomTabBarInset;
