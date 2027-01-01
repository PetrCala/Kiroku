import variables from '@styles/variables';

/** How much room a screen of some height has for the drink buttons. */
type DrinkButtonDensity = {
  /** Smaller type on the tiles */
  isShort: boolean;

  /** Less space everywhere too. A tiny screen is a short one as well. */
  isTiny: boolean;
};

function getDrinkButtonDensity(windowHeight: number): DrinkButtonDensity {
  return {
    isShort: windowHeight <= variables.drinkButtonShortHeightBreakpoint,
    isTiny: windowHeight <= variables.drinkButtonTinyHeightBreakpoint,
  };
}

export default getDrinkButtonDensity;
export type {DrinkButtonDensity};
