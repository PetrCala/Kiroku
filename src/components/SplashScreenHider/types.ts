import type {ReactNode} from 'react';

type SplashScreenHiderProps = {
  /** Callback fired after the hide animation completes */
  onHide: () => void;

  /** When true, triggers the hide animation */
  shouldHideSplash: boolean;

  /**
   * Native only: the native splash may dissolve onto the JS overlay ahead of
   * `shouldHideSplash`. The overlay itself stays up until `shouldHideSplash`.
   * Web has no overlay under its #splash div, so it ignores this.
   */
  canDissolveNativeSplash?: boolean;
};

type SplashScreenHiderReturnType = ReactNode;

export type {SplashScreenHiderProps, SplashScreenHiderReturnType};
