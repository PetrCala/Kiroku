/**
 * The arithmetic behind the photo viewer's gestures, kept apart from them so it
 * can be tested without a phone. Every function is a worklet: the gestures call
 * them on the UI thread.
 */

/** How far a photo can be pinched in. */
const MAX_SCALE = 4;

/** What a double tap zooms a photo to. */
const DOUBLE_TAP_SCALE = 2.5;

/** A pinch may go a little past fully out while the fingers are down. */
const MIN_PINCH_SCALE = 0.8;

/** A photo counts as zoomed in past this, which turns a drag into moving it. */
const ZOOMED_SCALE = 1.01;

/** A sideways drag past this share of the width turns the page. */
const PAGE_TURN_SHARE = 0.25;

/** A flick at least this fast turns the page whatever its length (pt/s). */
const PAGE_TURN_VELOCITY = 500;

/** How much of a drag past the first or last photo still moves it. */
const EDGE_RESISTANCE = 0.35;

/** A drag down past this closes the viewer... */
const DISMISS_DISTANCE = 120;

/** ...and so does a flick down at least this fast (pt/s). */
const DISMISS_VELOCITY = 800;

/** Let go of to close, a photo flies off at least this fast (pt/s)... */
const CLOSE_SPEED = 2000;

/** ...and takes this long at the most and at the least (ms). */
const CLOSE_MAX_MS = 200;
const CLOSE_MIN_MS = 100;

type Size = {
  width: number;
  height: number;
};

/** What a one-finger drag does, decided when it starts. */
const PAN_MODE = {
  /** Nothing: an upward drag, or a sideways one with a single photo. */
  NONE: 0,
  /** Turns to the next or previous photo. */
  PAGE: 1,
  /** Pulls the photo down to close the viewer. */
  DISMISS: 2,
  /** Moves a zoomed photo around. */
  MOVE: 3,
} as const;

type PanMode = (typeof PAN_MODE)[keyof typeof PAN_MODE];

/**
 * The size a photo is drawn at to fit the stage whole, never cropped. A photo
 * whose size isn't known fills the stage, and the image itself fits inside.
 */
function getFittedSize(photo: Partial<Size> | undefined, stage: Size): Size {
  'worklet';

  const width = photo?.width ?? 0;
  const height = photo?.height ?? 0;
  if (width <= 0 || height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return stage;
  }
  const ratio = Math.min(stage.width / width, stage.height / height);
  return {width: width * ratio, height: height * ratio};
}

/**
 * How far a zoomed photo may be moved along one axis: until its edge meets the
 * stage's. A photo that is still smaller than the stage stays centred.
 */
function getMaxOffset(
  fittedLength: number,
  stageLength: number,
  scale: number,
): number {
  'worklet';

  return Math.max(0, (fittedLength * scale - stageLength) / 2);
}

function clamp(value: number, min: number, max: number): number {
  'worklet';

  return Math.min(max, Math.max(min, value));
}

/** An offset kept inside what `getMaxOffset` allows. */
function clampOffset(
  offset: number,
  fittedLength: number,
  stageLength: number,
  scale: number,
): number {
  'worklet';

  const max = getMaxOffset(fittedLength, stageLength, scale);
  return clamp(offset, -max, max);
}

/**
 * Where a photo has to move for the point under the fingers to stay under
 * them while it scales: the pinch zooms into what it was started on, and moving
 * both fingers moves the photo along. Focal points are from the stage's centre.
 */
function getPinchOffset(
  startFocal: number,
  focal: number,
  startOffset: number,
  startScale: number,
  scale: number,
): number {
  'worklet';

  return focal - (scale * (startFocal - startOffset)) / startScale;
}

/** What a drag that has just started does. */
function getPanMode(
  translationX: number,
  translationY: number,
  scale: number,
  photoCount: number,
): PanMode {
  'worklet';

  if (scale > ZOOMED_SCALE) {
    return PAN_MODE.MOVE;
  }
  if (Math.abs(translationX) > Math.abs(translationY)) {
    return photoCount > 1 ? PAN_MODE.PAGE : PAN_MODE.NONE;
  }
  return translationY > 0 ? PAN_MODE.DISMISS : PAN_MODE.NONE;
}

/** How far the strip of photos follows a sideways drag. */
function getPageDrag(
  translationX: number,
  index: number,
  photoCount: number,
): number {
  'worklet';

  const isPastFirst = index === 0 && translationX > 0;
  const isPastLast = index === photoCount - 1 && translationX < 0;
  return isPastFirst || isPastLast
    ? translationX * EDGE_RESISTANCE
    : translationX;
}

/** The photo a sideways drag lands on when the finger lets go. */
function getSettledIndex(
  index: number,
  photoCount: number,
  translationX: number,
  velocityX: number,
  pageWidth: number,
): number {
  'worklet';

  // Dragging left (a negative translation) moves on to the next photo.
  const dragDirection = -Math.sign(translationX);
  if (Math.abs(velocityX) > PAGE_TURN_VELOCITY) {
    const flickDirection = -Math.sign(velocityX);
    // A flick back the way the drag came keeps the photo.
    if (dragDirection !== 0 && flickDirection !== dragDirection) {
      return index;
    }
    return clamp(index + flickDirection, 0, photoCount - 1);
  }
  if (Math.abs(translationX) > pageWidth * PAGE_TURN_SHARE) {
    return clamp(index + dragDirection, 0, photoCount - 1);
  }
  return index;
}

/** Whether a drag down, let go of, closes the viewer. */
function shouldDismiss(translationY: number, velocityY: number): boolean {
  'worklet';

  return translationY > DISMISS_DISTANCE || velocityY > DISMISS_VELOCITY;
}

/**
 * How long a photo let go of takes to fly the rest of the way down. The viewer
 * takes every touch until it's gone, so it carries on about as fast as it was
 * thrown, faster after a slow drag, and is gone in 100 to 200 ms.
 */
function getCloseDuration(distanceLeft: number, velocityY: number): number {
  'worklet';

  const speed = Math.max(velocityY, CLOSE_SPEED);
  return clamp(
    (Math.max(distanceLeft, 0) / speed) * 1000,
    CLOSE_MIN_MS,
    CLOSE_MAX_MS,
  );
}

export {
  clamp,
  clampOffset,
  DOUBLE_TAP_SCALE,
  getCloseDuration,
  getFittedSize,
  getMaxOffset,
  getPageDrag,
  getPanMode,
  getPinchOffset,
  getSettledIndex,
  MAX_SCALE,
  MIN_PINCH_SCALE,
  PAN_MODE,
  shouldDismiss,
  ZOOMED_SCALE,
};
export type {PanMode, Size};
