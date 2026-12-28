import * as PhotoPicker from '@libs/PhotoPicker';
import type {
  PickedPhoto,
  PickResult,
  PreparedPhoto,
} from '@libs/PhotoPicker/types';
import CONST from '@src/CONST';

/** The photo picker, set up for photos of a session. */

const KIND = CONST.IMAGE_UPLOAD_KIND.SESSION;

/** Let the user pick up to `limit` photos from their library. */
function pickFromLibrary(limit: number): Promise<PickResult> {
  return PhotoPicker.pickFromLibrary({kind: KIND, limit});
}

/** Open the camera for one photo. */
function takePhoto(): Promise<PickResult> {
  return PhotoPicker.takePhoto(KIND);
}

/** Resize and encode a picked photo to the session photo profile. */
function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  return PhotoPicker.preparePhoto(photo, KIND);
}

export {pickFromLibrary, preparePhoto, takePhoto};
export {canTakePhoto, mustOpenOnTap, releasePhoto} from '@libs/PhotoPicker';
