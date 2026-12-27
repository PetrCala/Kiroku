import {useSyncExternalStore} from 'react';

/**
 * Whether a photo is up full screen. The viewer takes React Native's modal
 * directly, so `ONYXKEYS.MODAL` doesn't know about it, and the menu and the
 * confirmation inside it would clear that key while the photo is still there.
 * Something that opens by itself asks here, so it doesn't land on a photo.
 */
let openCount = 0;
const listeners = new Set<() => void>();

function changeOpenCount(by: number) {
  openCount += by;
  listeners.forEach(listener => listener());
}

/** A viewer is up, until the function this returns is called. */
function markSessionPhotoViewerOpen(): () => void {
  changeOpenCount(1);
  return () => changeOpenCount(-1);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isAnyOpen = () => openCount > 0;

function useIsSessionPhotoViewerOpen(): boolean {
  return useSyncExternalStore(subscribe, isAnyOpen, isAnyOpen);
}

export {markSessionPhotoViewerOpen, useIsSessionPhotoViewerOpen};
