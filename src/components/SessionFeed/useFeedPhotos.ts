import {useCallback, useEffect, useMemo, useState} from 'react';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {
  DrinkingSessionId,
  SessionPhoto,
  SessionPhotoId,
  SessionPhotos,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type SignedUrl = {url: string; expires_at: number};

/** A photo of a card, with the url to show it from as soon as there is one. */
type FeedPhoto = {
  id: SessionPhotoId;
  photo: SessionPhoto;

  /** One that expired is still here: the image may be in the cache. */
  signed: SignedUrl | undefined;
};

type FeedPhotos = {
  /** Oldest first, as in the gallery */
  photos: FeedPhoto[];

  /** Get new urls if this one has expired, for when its image won't load */
  onLoadError: (photo: FeedPhoto) => void;
};

/**
 * The urls the cards asked for themselves, by the photo's path, for as long as
 * the app runs. A list draws its cards anew as they scroll in and out, and
 * without this each time would be a request and an empty frame. Never stored:
 * see `useSessionPhotoUrls`.
 */
const fetchedUrls = new Map<string, SignedUrl>();

/** A friend's photo comes with a url of its own, the user's own doesn't. */
function getKnownUrl(
  photo: SessionPhoto & Partial<SignedUrl>,
): SignedUrl | undefined {
  const fetched = fetchedUrls.get(photo.path);
  const sent =
    photo.url !== undefined && photo.expires_at !== undefined
      ? {url: photo.url, expires_at: photo.expires_at}
      : undefined;
  if (!fetched || !sent) {
    return fetched ?? sent;
  }
  return fetched.expires_at > sent.expires_at ? fetched : sent;
}

/**
 * A card's photos, oldest first, with somewhere to show them from. The feed
 * sends friends' photos signed, so a request goes out only when a url is
 * missing (the user's own sessions), had expired by the time the card was drawn,
 * or expires before its image was loaded.
 */
function useFeedPhotos(
  sessionId: DrinkingSessionId,
  photos: SessionPhotos,
  ownerID: UserID | undefined,
): FeedPhotos {
  const [drawnAt] = useState(() => Date.now());
  const [hasExpired, setHasExpired] = useState(false);
  const known = useMemo(
    () =>
      Object.entries(photos)
        .sort(([, a], [, b]) => a.added_at - b.added_at)
        .map(([id, photo]) => ({id, photo, signed: getKnownUrl(photo)})),
    [photos],
  );
  const needsUrls =
    hasExpired ||
    known.some(({signed}) => !signed || signed.expires_at <= drawnAt);
  const {photos: fetched, refresh} = useSessionPhotoUrls(
    needsUrls ? sessionId : undefined,
    photos,
    ownerID,
  );

  useEffect(() => {
    Object.values(fetched).forEach(photo => {
      fetchedUrls.set(photo.path, photo);
    });
  }, [fetched]);

  const onLoadError = useCallback(
    ({signed}: FeedPhoto) => {
      if (!signed || signed.expires_at > Date.now()) {
        return;
      }
      setHasExpired(true);
      refresh();
    },
    [refresh],
  );

  return {
    photos: known.map(({id, photo, signed}) => ({
      id,
      photo,
      signed: fetched[id] ?? signed,
    })),
    onLoadError,
  };
}

export default useFeedPhotos;
export type {FeedPhoto};
