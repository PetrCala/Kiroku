import {useState, useSyncExternalStore} from 'react';
import * as HomeLook from '@libs/Plus/homeLook';
import type {HomeLook as Look} from '@libs/Plus/homeLook';

const subscribeToNothing = () => () => undefined;

/**
 * What our own ads know of Home and the sessions (`@libs/Plus/homeLook`), a part
 * of it. Renders when that part changes, and not at all while nobody looks at
 * Home, whatever happens there.
 *
 * @param isNeeded - `false` for somebody who has no use for it now, with the plan
 *   off above all. They get what it is when they render, and hear nothing
 */
function useHomeLook<TPart>(
  isNeeded: boolean,
  select: (look: Look) => TPart,
): TPart {
  return useSyncExternalStore(
    isNeeded ? HomeLook.subscribeToLook : subscribeToNothing,
    () => select(HomeLook.getLook()),
  );
}

/**
 * Whether nobody is looking at Home right now, so that no ad may come up. Only
 * the answer: it doesn't render when that changes.
 */
function useIsHomeHeld(): boolean {
  return useSyncExternalStore(subscribeToNothing, HomeLook.isHeld);
}

/** Whether Home is in front. The same, unless it's needed. */
function useIsHomeInFront(isNeeded: boolean): boolean {
  return useSyncExternalStore(
    isNeeded ? HomeLook.subscribeToPlace : subscribeToNothing,
    HomeLook.isHomeInFront,
  );
}

/**
 * Whether anybody has looked at Home since the component is there. Home puts up
 * its content anew as a session starts, and what's in it then waits for that.
 */
function useIsHomeSeen(): boolean {
  const [heldVisitNo] = useState(() =>
    HomeLook.isHeld() ? HomeLook.getLook().visitNo : undefined,
  );
  const visitNo = useHomeLook(heldVisitNo !== undefined, look => look.visitNo);
  return visitNo !== heldVisitNo;
}

export default useHomeLook;
export {useIsHomeHeld, useIsHomeInFront, useIsHomeSeen};
