import type {ImageUploadKind} from '@libs/API/parameters';
import CONST from '@src/CONST';
import type {PhotoCrop} from './types';

/** How a given image kind is cropped, resized and compressed before upload. */
type ImageProfile = {
  /**
   * Target aspect ratio as `[w, h]`, or `null` to keep the source framing. An
   * avatar is always a square; cropping a session photo to a fixed ratio would
   * throw away part of what it shows.
   */
  aspectRatio: readonly [number, number] | null;

  /** Width the image is resized to; height follows proportionally. */
  outputWidth: number;

  /** JPEG quality. */
  quality: number;
};

/** The prepare-before-upload profile for an image kind. */
function getImageProfile(kind: ImageUploadKind): ImageProfile {
  const profile = CONST.IMAGE_UPLOAD_PROFILE[kind];
  return {
    aspectRatio: profile.ASPECT_RATIO,
    outputWidth: profile.OUTPUT_WIDTH,
    quality: profile.QUALITY,
  };
}

type CropRect = {
  originX: number;
  originY: number;
  width: number;
  height: number;
};

/** The chosen part of a `srcWidth x srcHeight` image in pixels, or all of it. */
function getChosenRect(
  srcWidth: number,
  srcHeight: number,
  crop: PhotoCrop | undefined,
): CropRect {
  if (!crop) {
    return {originX: 0, originY: 0, width: srcWidth, height: srcHeight};
  }
  const originX = Math.round(crop.x * srcWidth);
  const originY = Math.round(crop.y * srcHeight);
  // Rounding both ends can add up to a pixel more than there is.
  return {
    originX,
    originY,
    width: Math.min(Math.round(crop.width * srcWidth), srcWidth - originX),
    height: Math.min(Math.round(crop.height * srcHeight), srcHeight - originY),
  };
}

/**
 * The rectangle to cut out of a `srcWidth x srcHeight` image: the part the user
 * chose, or the whole image when they chose none, brought to `aspectRatio`
 * around its middle. A `null` ratio keeps the framing.
 *
 * The ratio is enforced even on a chosen part, whose sides can be a pixel apart
 * after rounding. Cropping before the resize is what makes distortion
 * impossible.
 */
function getCropRect(
  srcWidth: number,
  srcHeight: number,
  aspectRatio: readonly [number, number] | null,
  crop?: PhotoCrop,
): CropRect {
  const chosen = getChosenRect(srcWidth, srcHeight, crop);
  if (!aspectRatio) {
    return chosen;
  }
  const targetRatio = aspectRatio[0] / aspectRatio[1];
  const chosenRatio = chosen.width / chosen.height;

  if (chosenRatio > targetRatio) {
    const width = Math.round(chosen.height * targetRatio);
    return {
      ...chosen,
      originX: chosen.originX + Math.floor((chosen.width - width) / 2),
      width,
    };
  }
  if (chosenRatio < targetRatio) {
    const height = Math.round(chosen.width / targetRatio);
    return {
      ...chosen,
      originY: chosen.originY + Math.floor((chosen.height - height) / 2),
      height,
    };
  }
  return chosen;
}

/**
 * The size the prepared image ends up at: `outputWidth` wide, height scaled
 * from the crop rectangle. Never upscales, so a small source keeps its own size
 * instead of being blown up into a blurrier, larger file. These are the numbers
 * reported to `finalize` as the photo's `w`/`h` (RFC §4.2), so they have to
 * match what is actually produced.
 */
function getOutputSize(
  cropWidth: number,
  cropHeight: number,
  outputWidth: number,
): {width: number; height: number} {
  const width = Math.max(1, Math.min(outputWidth, cropWidth));
  return {
    width,
    height: Math.max(1, Math.round((cropHeight / cropWidth) * width)),
  };
}

export {getCropRect, getImageProfile, getOutputSize};
export type {ImageProfile};
