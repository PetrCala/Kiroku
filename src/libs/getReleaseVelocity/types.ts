/**
 * The speed a finger had as it let go, for the `onEnd` of a pan.
 *
 * @param velocity `velocityX` or `velocityY` of that event, in px per second
 */
type GetReleaseVelocity = (velocity: number) => number;

export default GetReleaseVelocity;
