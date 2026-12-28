import {useCallback, useEffect, useMemo, useRef} from 'react';
import {
  getKnownUrls,
  keepFetchedUrls,
} from '@components/SessionFeed/useFeedPhotos';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoUrls} from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {
  DrinkingSessionId,
  SessionPhotoId,
  SessionPhotos,
} from '@src/types/onyx';

const NO_PHOTOS: FeedPhoto[] = [];

type OwnSessionPhotos = {
  /**
   * The photos that are on the session, oldest first, for the top of the
   * page. A photo that is still uploading isn't one of them.
   */
  photos: FeedPhoto[];

  /**
   * Their urls as fetched, for the photo section further down, so the page
   * asks for them once. `undefined` while this is off: the section then asks
   * for itself, as it always did.
   */
  urls: SessionPhotoUrls | undefined;

  /** A photo on top wouldn't load: get new urls, once for each url that fails */
  onLoadError: (photoId: SessionPhotoId) => void;
};

/**
 * The signed-in user's own photos for the top of their session page.
 *
 * A friend's photos come signed with the feed. Your own are records on the
 * session, and their urls have to be asked for (`useSessionPhotoUrls`). The
 * page asks once, for the top and for the photo section together. Until the
 * answer is in, a url one of Home's cards got for the same photo is used, so a
 * page opened from the feed has its photo from the first frame.
 *
 * @param isOn Whether the page has a photo on top at all. Off, nothing is
 * fetched here.
 */
function useOwnSessionPhotos(
  sessionId: DrinkingSessionId,
  photos: SessionPhotos | undefined,
  isOn: boolean,
): OwnSessionPhotos {
  const urls = useSessionPhotoUrls(isOn ? sessionId : undefined, photos);
  const {photos: fetched, refresh} = urls;

  // The cards show the same photos, and keep what they fetch the same way.
  useEffect(() => {
    keepFetchedUrls(fetched);
  }, [fetched]);

  const pagePhotos = useMemo(
    () =>
      isOn && photos
        ? Object.entries(photos)
            .sort(([, a], [, b]) => a.added_at - b.added_at)
            .map(([id, photo]) => ({
              id,
              photo,
              signed: fetched[id] ?? getKnownUrls(photo),
            }))
        : NO_PHOTOS,
    [isOn, photos, fetched],
  );

  // Each url that fails leads to one fresh fetch, so a broken photo can't
  // fetch in a loop, and a fresh url that expires later still gets its own.
  const failedUrls = useRef(new Set<string>());
  const onLoadError = useCallback(
    (photoId: SessionPhotoId) => {
      const url = fetched[photoId]?.url;
      if (!url || failedUrls.current.has(url)) {
        return;
      }
      failedUrls.current.add(url);
      refresh();
    },
    [fetched, refresh],
  );

  return {photos: pagePhotos, urls: isOn ? urls : undefined, onLoadError};
}

export default useOwnSessionPhotos;
export type {OwnSessionPhotos};
