import type AddInputListener from './types';

const MODIFIER_KEYS = ['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'];

/**
 * Whether a key may be about the window and not about the page. Alt+Tab,
 * Ctrl+Tab and their like bring the page to the front, and what's left of them
 * can still arrive in it: the keys are held for a moment longer. They can't be
 * told from a shortcut meant for the page, so no key counts together with Alt,
 * Ctrl or Cmd, none of these alone, and none that was held down before.
 */
function isMaybeForWindow(event: KeyboardEvent): boolean {
  return (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.repeat ||
    MODIFIER_KEYS.includes(event.key)
  );
}

/**
 * The keyboard and the mouse wheel, which is what a finger does on a phone.
 *
 * A click isn't here: that's a touch, and the screens hear of those. The click
 * that brings the window to the front counts as one too. It can't be told from
 * any other, and it does land on what's under it, a drink's button for one. A
 * click on the browser's tab never reaches the page.
 */
const addInputListener: AddInputListener = callback => {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isMaybeForWindow(event)) {
      return;
    }
    callback();
  };
  const onWheel = () => callback();
  // On the way down, before anything on the page can stop them.
  document.addEventListener('keydown', onKeyDown, {capture: true});
  document.addEventListener('wheel', onWheel, {capture: true, passive: true});
  return () => {
    document.removeEventListener('keydown', onKeyDown, {capture: true});
    document.removeEventListener('wheel', onWheel, {capture: true});
  };
};

export default addInputListener;
