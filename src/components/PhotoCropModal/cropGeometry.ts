/**
 * The arithmetic behind the crop screen, kept apart from its gestures so it can
 * be tested without a phone. Offsets are how far the photo's centre is from the
 * circle's. At scale 1 the photo's shorter side is as long as the circle is
 * wide, so the photo always covers the circle.
 */
import {
  clamp,
  clampOffset,
  getMaxOffset,
  MAX_SCALE,
} from '@components/SessionPhotoViewer/viewerGeometry';
import type {Size} from '@components/SessionPhotoViewer/viewerGeometry';
import type {PhotoCrop} from '@libs/PhotoPicker/types';

/** The room left between the circle and the nearest edges of the screen. */
const CIRCLE_MARGIN = 16;

/** The circle grows no further than this on a wide screen. */
const MAX_CIRCLE_SIZE = 480;

/** How much of a drag still moves the photo once its edge is in the circle. */
const EDGE_RESISTANCE = 0.35;

/** How fast a mouse wheel zooms, per pixel it scrolls. */
const WHEEL_ZOOM_SPEED = 0.002;

/** A pinch on a trackpad reports the same way, in much smaller steps. */
const TRACKPAD_PINCH_SPEED = 0.01;

/** What a browser that counts a wheel in lines takes a line for, in pixels. */
const WHEEL_LINE_HEIGHT = 16;

/** Where the photo is under the circle. */
type CropPosition = {
  scale: number;
  offsetX: number;
  offsetY: number;
};

function getCircleSize(stage: Size): number {
  const shorterSide = Math.min(stage.width, stage.height);
  return clamp(shorterSide - 2 * CIRCLE_MARGIN, 0, MAX_CIRCLE_SIZE);
}

/** The size a photo is drawn at so that it just covers the circle. */
function getCoverSize(photo: Size, circleSize: number): Size {
  const ratio = circleSize / Math.min(photo.width, photo.height);
  return {width: photo.width * ratio, height: photo.height * ratio};
}

/**
 * Where a drag moves the photo to along one axis. It follows the finger until
 * its edge meets the circle's, and drags behind from there.
 */
function getDraggedOffset(
  offset: number,
  change: number,
  coverLength: number,
  circleSize: number,
  scale: number,
): number {
  'worklet';

  const max = getMaxOffset(coverLength, circleSize, scale);
  const next = offset + change;
  const isPastEdge = Math.abs(next) > max;
  const isMovingOut = Math.abs(next) > Math.abs(offset);
  return isPastEdge && isMovingOut ? offset + change * EDGE_RESISTANCE : next;
}

/** What one turn of the wheel multiplies the zoom by. */
function getWheelZoom(
  event: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>,
): number {
  const pixels = event.deltaY * (event.deltaMode === 1 ? WHEEL_LINE_HEIGHT : 1);
  // Browsers report a trackpad pinch as a wheel with the control key held.
  const speed = event.ctrlKey ? TRACKPAD_PINCH_SPEED : WHEEL_ZOOM_SPEED;
  return Math.exp(-pixels * speed);
}

/**
 * The square around the circle, as shares of the photo. The position is brought
 * back inside the photo first, since a photo can still be on its way back from
 * a drag past its edge.
 */
function getPhotoCrop(
  {scale, offsetX, offsetY}: CropPosition,
  cover: Size,
  circleSize: number,
): PhotoCrop {
  const settledScale = clamp(scale, 1, MAX_SCALE);
  const width = cover.width * settledScale;
  const height = cover.height * settledScale;
  const x = clampOffset(offsetX, cover.width, circleSize, settledScale);
  const y = clampOffset(offsetY, cover.height, circleSize, settledScale);
  return {
    x: ((width - circleSize) / 2 - x) / width,
    y: ((height - circleSize) / 2 - y) / height,
    width: circleSize / width,
    height: circleSize / height,
  };
}

/** Everything around the circle, as an SVG path with the circle as its hole. */
function getMaskPath(stage: Size, circleSize: number): string {
  const radius = circleSize / 2;
  const left = stage.width / 2 - radius;
  const middle = stage.height / 2;
  const half = `${radius} ${radius} 0 1 0`;
  return [
    `M0 0H${stage.width}V${stage.height}H0Z`,
    `M${left} ${middle}`,
    `a${half} ${circleSize} 0`,
    `a${half} ${-circleSize} 0Z`,
  ].join('');
}

export {
  getCircleSize,
  getCoverSize,
  getDraggedOffset,
  getMaskPath,
  getPhotoCrop,
  getWheelZoom,
};
export type {CropPosition};
