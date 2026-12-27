import Log from '@libs/Log';
import type {LogoLayout} from './types';

function resolveAfter(delay: number): Promise<void> {
  return new Promise<void>(resolve => {
    setTimeout(resolve, delay);
  });
}

function hide(): Promise<void> {
  Log.info('[BootSplash] hiding splash screen', false);

  return document.fonts.ready.then(() => {
    const splash = document.getElementById('splash');
    if (splash) {
      splash.style.opacity = '0';
    }

    return resolveAfter(250).then(() => {
      if (!splash?.parentNode) {
        return;
      }
      splash.parentNode.removeChild(splash);
    });
  });
}

/** Web has no overlay that has to match the splash. */
function getLogoLayout(): Promise<LogoLayout | undefined> {
  return Promise.resolve(undefined);
}

export default {hide, getLogoLayout};
