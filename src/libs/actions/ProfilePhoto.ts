import * as PhotoPicker from '@libs/PhotoPicker';
import type {PickedPhoto} from '@libs/PhotoPicker/types';
import CONST from '@src/CONST';
import {uploadImage} from './Image';

/**
 * Crop, resize and upload a picked photo as the user's profile photo.
 *
 * The server's answer puts the new `profile.photo_url` into Onyx, so every
 * avatar in the app follows by itself. Rejects when any step fails, and the old
 * photo then stays.
 *
 * @param picked The photo as the picker returned it.
 * @param onPrepared Receives the cropped photo's local uri once it's ready, for
 *   showing it while it uploads. Don't start loading it after the returned
 *   promise settles: the uri is let go of then.
 */
async function uploadProfilePhoto(
  picked: PickedPhoto,
  onPrepared: (uri: string) => void,
): Promise<void> {
  const kind = CONST.IMAGE_UPLOAD_KIND.AVATAR;
  let preparedUri: string | undefined;
  try {
    const prepared = await PhotoPicker.preparePhoto(picked, kind);
    preparedUri = prepared.uri;
    onPrepared(prepared.uri);
    // The file is small enough that its upload takes about a second, so how
    // far it has got isn't worth showing.
    await uploadImage(kind, prepared.uri, () => {});
  } finally {
    PhotoPicker.releasePhoto(picked.uri);
    if (preparedUri) {
      PhotoPicker.releasePhoto(preparedUri);
    }
  }
}

export {
  // eslint-disable-next-line import/prefer-default-export
  uploadProfilePhoto,
};
