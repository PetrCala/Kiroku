import {useCallback, useEffect, useMemo, useState} from 'react';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {
  DrinkingSessionId,
  SessionPhoto,
  SessionPhotoId,
  SessionPhotos,
  SignedSessionPhotos,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {FeedPhotoCard} from './pickFeedPhotoFile';

/** Where a photo can be shown from. Its urls come and expire together. */
type SignedUrls = {
  /** The signed url of the photo's own file */
  url: string;

  /** When the urls stop working (ms) */
  expires_at: number;

  /**
   * The photo's card-size file as it came with them. It can be loaded only
   * with a url of its own.
   */
  card?: FeedPhotoCard;
};

/** A photo of a card, with the urls to show it from as soon as there are any. */
type FeedPhoto = {
  id: SessionPhotoId;
  photo: SessionPhoto;

  /** Ones that expired are still here: the image may be in the cache. */
  signed: SignedUrls | undefined;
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
const fetchedUrls = new Map<string, SignedUrls>();

/**
 * A friend's photo comes with urls of its own, the user's own doesn't. A card
 * file counts only as part of them: on a record that has no url, it has none
 * either.
 */
function getKnownUrls(
  photo: SessionPhoto & Partial<Pick<SignedUrls, 'url' | 'expires_at'>>,
): SignedUrls | undefined {
  const fetched = fetchedUrls.get(photo.path);
  const sent =
    photo.url !== undefined && photo.expires_at !== undefined
      ? {url: photo.url, expires_at: photo.expires_at, card: photo.card}
      : undefined;
  if (!fetched || !sent) {
    return fetched ?? sent;
  }
  return fetched.expires_at > sent.expires_at ? fetched : sent;
}

/** Keep the urls a card asked for, for the cards that are drawn after it. */
function keepFetchedUrls(photos: SignedSessionPhotos): void {
  Object.values(photos).forEach(photo => {
    fetchedUrls.set(photo.path, photo);
  });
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
        .map(([id, photo]) => ({id, photo, signed: getKnownUrls(photo)})),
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
    keepFetchedUrls(fetched);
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
export {getKnownUrls, keepFetchedUrls};
export type {FeedPhoto, FeedPhotos};
