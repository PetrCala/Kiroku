import {ImageManipulator, SaveFormat} from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import type {ImageUploadKind} from '@libs/API/parameters';
import checkPermission from '@libs/Permissions/checkPermission';
import requestPermission from '@libs/Permissions/requestPermission';
import CONST from '@src/CONST';
import {getCropRect, getImageProfile, getOutputSize} from './imageProfile';
import type {
  PickedPhoto,
  PickOptions,
  PickResult,
  PreparedPhoto,
} from './types';

/**
 * Picking and preparing photos on a phone. The web sibling (`index.web.ts`)
 * does the same with a file input and a canvas, so both platforms upload the
 * same bytes at the same reported size.
 */

const NOTHING_PICKED: PickResult = {photos: [], skippedCount: 0};

/** JPEG quality the picker hands photos back at. */
const PICKER_QUALITY = 0.8;

/** Whether the camera may be used, asking for it when it is not yet. */
async function hasCameraPermission(): Promise<boolean> {
  if (await checkPermission('camera')) {
    return true;
  }
  // A refusal explains itself: requestPermission offers the way to Settings.
  return requestPermission('camera');
}

/**
 * The system's own cropper, for a kind that is always cropped to one ratio (a
 * profile photo). Any other kind keeps the frame it was shot in.
 */
function getCropperOptions(
  kind: ImageUploadKind,
): Pick<ImagePicker.ImagePickerOptions, 'allowsEditing' | 'aspect'> {
  const {aspectRatio} = getImageProfile(kind);
  if (!aspectRatio) {
    return {};
  }
  return {allowsEditing: true, aspect: [aspectRatio[0], aspectRatio[1]]};
}

/**
 * The picked photos that fit under `limit`. The library is told the limit, but
 * an older Android picker can ignore it, so the cut is made here as well.
 */
function toPickResult(
  result: ImagePicker.ImagePickerResult,
  limit: number,
): PickResult {
  if (result.canceled) {
    return NOTHING_PICKED;
  }
  const photos = (result.assets ?? [])
    .filter(asset => typeof asset.uri === 'string' && asset.uri !== '')
    .map(asset => ({uri: asset.uri, width: asset.width, height: asset.height}));
  return {
    photos: photos.slice(0, Math.max(0, limit)),
    skippedCount: Math.max(0, photos.length - limit),
  };
}

/** Whether this device can take a photo here. Every phone has a camera. */
function canTakePhoto(): boolean {
  return true;
}

/**
 * Whether a picker has to open inside the tap that asked for it. A phone's
 * pickers open whenever they're called.
 */
function mustOpenOnTap(): boolean {
  return false;
}

/**
 * Let the user pick up to `limit` photos from their library, several at once
 * when there is room for more than one.
 *
 * It asks for no permission. The system's picker runs outside the app and hands
 * over only what was picked, so there is nothing to grant, and somebody who
 * once refused access to their photos can still pick one.
 */
async function pickFromLibrary({
  kind,
  limit,
}: PickOptions): Promise<PickResult> {
  if (limit <= 0) {
    return NOTHING_PICKED;
  }
  const cropper = getCropperOptions(kind);
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: PICKER_QUALITY,
    // The cropper takes one photo at a time.
    ...(cropper.allowsEditing
      ? cropper
      : {
          allowsMultipleSelection: true,
          selectionLimit: limit,
          // Photos arrive in the order they were tapped, and the gallery
          // keeps it.
          orderedSelection: true,
        }),
  });
  return toPickResult(result, limit);
}

/** Open the camera for one photo. A profile photo starts on the front one. */
async function takePhoto(kind: ImageUploadKind): Promise<PickResult> {
  if (!(await hasCameraPermission())) {
    return NOTHING_PICKED;
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: PICKER_QUALITY,
    cameraType:
      kind === CONST.IMAGE_UPLOAD_KIND.AVATAR
        ? ImagePicker.CameraType.front
        : ImagePicker.CameraType.back,
    ...getCropperOptions(kind),
  });
  return toPickResult(result, 1);
}

/**
 * Crop, resize and encode a picked photo to its kind's profile.
 *
 * The crop comes first, although the system's cropper may have run already:
 * Android's does not always keep to the ratio it was asked for. The resize then
 * sets the width alone and the height follows, so nothing is ever stretched.
 */
async function preparePhoto(
  photo: PickedPhoto,
  kind: ImageUploadKind,
): Promise<PreparedPhoto> {
  const profile = getImageProfile(kind);
  const context = ImageManipulator.manipulate(photo.uri);
  let fallback = {width: photo.width ?? 0, height: photo.height ?? 0};
  if (photo.width && photo.height) {
    const crop = getCropRect(photo.width, photo.height, profile.aspectRatio);
    fallback = getOutputSize(crop.width, crop.height, profile.outputWidth);
    if (profile.aspectRatio) {
      context.crop(crop);
    }
    context.resize({width: fallback.width});
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({
    compress: profile.quality,
    format: SaveFormat.JPEG,
  });
  // Both hold a full-size bitmap in native memory until they're released.
  context.release();
  image.release();
  if (!saved.uri) {
    throw new Error('The photo could not be prepared for upload');
  }
  // The manipulator reports what the bytes actually are, which is what every
  // reader lays out against. The computed size covers a platform that omits it.
  return {
    uri: saved.uri,
    width: saved.width || fallback.width,
    height: saved.height || fallback.height,
  };
}

/**
 * Let go of a local uri once its upload is over. Nothing to do on a phone:
 * the picker and the manipulator write to the app's cache, which the OS clears.
 */
const releasePhoto: (uri: string) => void = () => {};

export {
  canTakePhoto,
  mustOpenOnTap,
  pickFromLibrary,
  preparePhoto,
  releasePhoto,
  takePhoto,
};
