import {NativeModules} from 'react-native';
import Log from '@libs/Log';
import type {LogoLayout} from './types';

const BootSplash = NativeModules.BootSplash;

function hide(): Promise<void> {
  Log.info('[BootSplash] hiding splash screen', false);
  return BootSplash.hide();
}

/**
 * Resolves with nothing on iOS, where the splash is a view inside the one React
 * fills, so a centered logo is already in the same place.
 */
function getLogoLayout(): Promise<LogoLayout | undefined> {
  return BootSplash.getLogoLayout?.() ?? Promise.resolve(undefined);
}

export default {hide, getLogoLayout};
