import type {SessionNumbers} from '@libs/SessionNumbers';
import type {DrinkingSessionId, SessionPhotoId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** One photo the viewer can show. */
type SessionPhotoViewerPhoto = {
  /** The photo's id on its session */
  id: SessionPhotoId;

  /** Its storage path, which a report names */
  path: string;

  /** Its size in pixels, so it's drawn at its shape before it loads */
  w: number;
  h: number;

  /** A signed url to show it from, or `undefined` while there's none yet */
  url: string | undefined;
};

type SessionPhotoViewerProps = {
  /** The session's photos, oldest first, as the gallery and the card show them */
  photos: SessionPhotoViewerPhoto[];

  /** The photo to open at: the one tapped, or the one on screen */
  initialIndex: number;

  /** The session the photos are on */
  sessionId: DrinkingSessionId;

  /**
   * The session's owner. Omitted for the signed-in user's own session, whose
   * photos can be removed; a friend's can be reported instead.
   */
  ownerID?: UserID;

  /**
   * Whether the user's own photos can be removed here. Not on a shared
   * session, which takes no photo changes yet. Defaults to true.
   */
  canRemove?: boolean;

  /**
   * The session's number and scale, worked out with the OWNER's preferences by
   * whoever opens the viewer (`getSessionNumbers`), as their card or page
   * already draws them.
   */
  numbers: SessionNumbers;

  /** Called when a photo can't be shown, for example because its url expired */
  onPhotoLoadError?: (photoId: SessionPhotoId) => void;

  /** Closes the viewer. Whoever opens it unmounts it here. */
  onClose: () => void;
};

export type {SessionPhotoViewerPhoto, SessionPhotoViewerProps};
