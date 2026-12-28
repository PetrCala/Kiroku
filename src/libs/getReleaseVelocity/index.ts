import type GetReleaseVelocity from './types';

/**
 * A finger that hasn't moved for this long when it lets go was holding still.
 *
 * A moving one reports once per frame, which is every 33 ms at worst (a phone
 * saving power), and lifts within a frame or two of its last move. The 40 ms
 * gesture-handler allows between two moves would take some of those flicks for
 * a hold. Somebody who stops on purpose rests for longer than this.
 */
const HOLD_MS = 100;

let lastMoveAt = 0;
let releasedAt = 0;

// On the window, and on the way down, to hear of a release before the gesture
// does. By the events' own times: a busy page gets to a release late, and a
// flick must not look like a hold for that.
const options = {capture: true, passive: true};
const noteMove = (event: PointerEvent) => {
  lastMoveAt = event.timeStamp;
};
const noteRelease = (event: PointerEvent) => {
  releasedAt = event.timeStamp;
};
window.addEventListener('pointermove', noteMove, options);
window.addEventListener('pointerup', noteRelease, options);
window.addEventListener('pointercancel', noteRelease, options);

/**
 * In a browser, gesture-handler 2.28 works the speed out on a move only. So a
 * release comes with the speed of the last move, however long ago that was, and
 * a finger that stopped before it let go would still count as a flick.
 *
 * Not a worklet: there is one thread here, and a worklet would keep the times
 * it was made with.
 */
const getReleaseVelocity: GetReleaseVelocity = velocity =>
  releasedAt - lastMoveAt > HOLD_MS ? 0 : velocity;

export default getReleaseVelocity;
