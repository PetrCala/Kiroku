import type {ReactNode} from 'react';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {DrinkingSessionId, SessionPhotoId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * A smaller file of a photo that's on the device already, because whoever
 * opened the viewer has just shown it. The viewer shows it while the photo
 * itself loads.
 */
type SessionPhotoViewerPlaceholder = {
  /** The signed url the file was loaded from */
  url: string;

  /** Its storage path, which the image cache keeps it under */
  path: string;
};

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

  /** What to show until the photo has loaded, if anything can be */
  placeholder?: SessionPhotoViewerPlaceholder;
};

/**
 * The viewer is about one session at a time: the one the photo on screen is
 * on. Where the photos are several people's (a joint card), whoever opens it
 * follows the photo on screen with `onIndexChange` and hands over that
 * session's `sessionId`, `ownerID`, `canRemove`, `numbers` and `owner`.
 */
type SessionPhotoViewerProps = {
  /** The photos, oldest first, as the gallery and the card show them */
  photos: SessionPhotoViewerPhoto[];

  /** The photo to open at: the one tapped, or the one on screen */
  initialIndex: number;

  /**
   * Called with the place of the photo on screen once a swipe has settled on
   * another one. A photo removed while the viewer is open moves nothing: the
   * one that takes its place is on screen, or the last one.
   */
  onIndexChange?: (index: number) => void;

  /** The session the photo on screen is on */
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

  /**
   * Whose the photo on screen is, drawn over the number: for photos of several
   * people's sessions, where the number alone doesn't say.
   */
  owner?: ReactNode;

  /** Called when a photo can't be shown, for example because its url expired */
  onPhotoLoadError?: (photoId: SessionPhotoId) => void;

  /** Closes the viewer. Whoever opens it unmounts it here. */
  onClose: () => void;
};

export type {
  SessionPhotoViewerPhoto,
  SessionPhotoViewerPlaceholder,
  SessionPhotoViewerProps,
};
