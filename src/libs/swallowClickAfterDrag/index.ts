import type SwallowClickAfterDrag from './types';

/** The click comes right behind the release. A later one is a new press. */
const CLICK_WINDOW_MS = 50;

/**
 * Keeps the release of a drag from pressing what it started on.
 *
 * A browser follows the release of the mouse with a click on whatever the drag
 * began and ended on. Content that moves along with the pointer is always that,
 * so a swipe would end by opening the row under it. Call this as the drag ends.
 */
const swallowClickAfterDrag: SwallowClickAfterDrag = () => {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener('click', swallow, {capture: true, once: true});
  setTimeout(
    () => window.removeEventListener('click', swallow, {capture: true}),
    CLICK_WINDOW_MS,
  );
};

export default swallowClickAfterDrag;
