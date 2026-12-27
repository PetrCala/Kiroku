type VisibilityStatus = 'visible' | 'hidden';

/**
 * Where the Android splash draws its logo: the size of the image, and how far
 * its center is from the center of the view React fills. All in dp.
 */
type LogoLayout = {
  size: number;
  offsetX: number;
  offsetY: number;
};

type BootSplashModule = {
  hide: () => Promise<void>;
  getVisibilityStatus: () => Promise<VisibilityStatus>;
  /** Android only. */
  getLogoLayout?: () => Promise<LogoLayout>;
};

export type {BootSplashModule, LogoLayout, VisibilityStatus};
