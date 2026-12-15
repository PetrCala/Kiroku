import canUseTouchScreen from '@libs/DeviceCapabilities/canUseTouchScreen';
import {
  getCropRect,
  getImageProfile,
  getOutputSize,
} from '@components/UploadImage/imageProfile';
import CONST from '@src/CONST';
import type {PickedPhoto, PickResult, PreparedPhoto} from './types';

/**
 * Web sibling of the phone picker. The library is a multiple-file input and
 * the camera is the same input with `capture`, which a phone browser opens
 * straight into its camera. The resize runs on a canvas to the same profile
 * the phone uses, so the upload pipeline gets the same bytes either way.
 */

/** Open the browser's file dialog and hand back what was chosen. */
function chooseFiles({
  multiple,
  capture,
}: {
  multiple: boolean;
  capture: boolean;
}): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    if (capture) {
      input.setAttribute('capture', 'environment');
    }
    input.onchange = () => resolve(Array.from(input.files ?? []));
    // Browsers that know it fire `cancel` when the dialog closes empty. Older
    // ones fire nothing and the promise never settles, which holds nothing.
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/** Keep the image files that fit under `limit`, each as an object url. */
function toPickResult(files: File[], limit: number): PickResult {
  const images = files.filter(file => file.type.startsWith('image/'));
  return {
    photos: images
      .slice(0, Math.max(0, limit))
      .map(file => ({uri: URL.createObjectURL(file)})),
    skippedCount: Math.max(0, images.length - limit),
  };
}

/**
 * Whether "Take photo" means anything here. A phone or tablet browser opens
 * its camera; a desktop one would only open the same file dialog again.
 */
function canTakePhoto(): boolean {
  return canUseTouchScreen();
}

/**
 * Whether a picker has to open inside the tap that asked for it. A browser
 * opens a file dialog only while the tap's user activation lasts, which a
 * closing menu's animation can outlive.
 */
function mustOpenOnTap(): boolean {
  return true;
}

/** Let the user pick up to `limit` photos, several at once. */
async function pickFromLibrary(limit: number): Promise<PickResult> {
  if (limit <= 0) {
    return {photos: [], skippedCount: 0};
  }
  const files = await chooseFiles({multiple: true, capture: false});
  return toPickResult(files, limit);
}

/** Open the camera for one photo, where the browser has one. */
async function takePhoto(): Promise<PickResult> {
  const files = await chooseFiles({multiple: false, capture: true});
  return toPickResult(files, 1);
}

function decodeImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The photo could not be read'));
    image.src = uri;
  });
}

/**
 * Resize and encode a picked photo on a canvas, to the session photo profile.
 * Mirrors the phone's crop-then-resize through the same helpers, so both
 * report the same `w`/`h` for the same photo.
 */
async function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  const profile = getImageProfile(CONST.IMAGE_UPLOAD_KIND.SESSION);
  const image = await decodeImage(photo.uri);
  const crop = getCropRect(
    image.naturalWidth,
    image.naturalHeight,
    profile.aspectRatio,
  );
  const output = getOutputSize(crop.width, crop.height, profile.outputWidth);

  const canvas = document.createElement('canvas');
  canvas.width = output.width;
  canvas.height = output.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context is unavailable');
  }
  context.drawImage(
    image,
    crop.originX,
    crop.originY,
    crop.width,
    crop.height,
    0,
    0,
    output.width,
    output.height,
  );
  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(resolve, 'image/jpeg', profile.quality);
  });
  if (!blob) {
    throw new Error('The photo could not be prepared for upload');
  }
  return {
    uri: URL.createObjectURL(blob),
    width: output.width,
    height: output.height,
  };
}

/** Free an object url once its upload is over, so the blob behind it goes. */
function releasePhoto(uri: string): void {
  if (uri.startsWith('blob:')) {
    URL.revokeObjectURL(uri);
  }
}

export {
  canTakePhoto,
  mustOpenOnTap,
  pickFromLibrary,
  preparePhoto,
  releasePhoto,
  takePhoto,
};
