import type {ImageUploadKind} from '@libs/API/parameters';

/** A photo the user picked or took, before it is prepared for upload. */
type PickedPhoto = {
  /**
   * Where the original lives on the device: a file uri on a phone, an object
   * url on web. The gallery previews the photo from it while it uploads.
   */
  uri: string;

  /** Pixel size, when the picker reports it. */
  width?: number;
  height?: number;
};

/** A photo resized and encoded for upload, with the size it actually is. */
type PreparedPhoto = {
  /** The encoded JPEG, as a local uri the upload can read. */
  uri: string;

  /**
   * The size of the encoded bytes. The server never sees them before the
   * gallery lays them out, so these are what it records as the photo's `w`
   * and `h` (RFC §4.2).
   */
  width: number;
  height: number;
};

/** What a picker returned: the photos that fit, and how many were left out. */
type PickResult = {
  photos: PickedPhoto[];

  /** How many picked photos did not fit under the limit. */
  skippedCount: number;
};

/** What the library is opened for. */
type PickOptions = {
  /** What the photos are for, which decides whether they are cropped. */
  kind: ImageUploadKind;

  /** The most photos the user can pick at once. */
  limit: number;
};

export type {PickedPhoto, PickOptions, PickResult, PreparedPhoto};
