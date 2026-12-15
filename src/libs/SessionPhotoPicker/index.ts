import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import checkPermission from '@libs/Permissions/checkPermission';
import requestPermission from '@libs/Permissions/requestPermission';
import type {PermissionKey} from '@libs/Permissions/types';
import {
  getCropRect,
  getImageProfile,
  getOutputSize,
} from '@components/UploadImage/imageProfile';
import CONST from '@src/CONST';
import type {PickedPhoto, PickResult, PreparedPhoto} from './types';

/**
 * Picking and preparing session photos on a phone. The web sibling
 * (`index.web.ts`) does the same with a file input and a canvas, so both
 * platforms upload the same bytes at the same reported size.
 */

const NOTHING_PICKED: PickResult = {photos: [], skippedCount: 0};

/** JPEG quality the picker hands photos back at, as the avatar picker does. */
const PICKER_QUALITY = 0.8;

/** Whether the OS permission is granted, asking for it when it is not yet. */
async function hasPermission(permission: PermissionKey): Promise<boolean> {
  if (await checkPermission(permission)) {
    return true;
  }
  // A refusal explains itself: requestPermission offers the way to Settings.
  return requestPermission(permission);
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

/** Let the user pick up to `limit` photos from their library, several at once. */
async function pickFromLibrary(limit: number): Promise<PickResult> {
  if (limit <= 0 || !(await hasPermission('read_photos'))) {
    return NOTHING_PICKED;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    // Photos arrive in the order they were tapped, and the gallery keeps it.
    orderedSelection: true,
    quality: PICKER_QUALITY,
  });
  return toPickResult(result, limit);
}

/** Open the camera for one photo. */
async function takePhoto(): Promise<PickResult> {
  if (!(await hasPermission('camera'))) {
    return NOTHING_PICKED;
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: PICKER_QUALITY,
  });
  return toPickResult(result, 1);
}

/**
 * Resize and encode a picked photo to the session photo profile. A session
 * photo keeps its own framing, so this only scales it down; the crop is there
 * for a profile that sets a ratio.
 */
async function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  const profile = getImageProfile(CONST.IMAGE_UPLOAD_KIND.SESSION);
  const actions: ImageManipulator.Action[] = [];
  let fallback = {width: photo.width ?? 0, height: photo.height ?? 0};
  if (photo.width && photo.height) {
    const crop = getCropRect(photo.width, photo.height, profile.aspectRatio);
    fallback = getOutputSize(crop.width, crop.height, profile.outputWidth);
    if (profile.aspectRatio) {
      actions.push({crop});
    }
    actions.push({resize: {width: fallback.width}});
  }
  const manipulated = await ImageManipulator.manipulateAsync(
    photo.uri,
    actions,
    {compress: profile.quality, format: ImageManipulator.SaveFormat.JPEG},
  );
  if (!manipulated.uri) {
    throw new Error('The photo could not be prepared for upload');
  }
  // The manipulator reports what the bytes actually are, which is what every
  // reader lays out against. The computed size covers a platform that omits it.
  return {
    uri: manipulated.uri,
    width: manipulated.width || fallback.width,
    height: manipulated.height || fallback.height,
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
