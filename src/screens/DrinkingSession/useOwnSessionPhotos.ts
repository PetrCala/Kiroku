import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  getKnownUrls,
  keepFetchedUrls,
} from '@components/SessionFeed/useFeedPhotos';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import useSessionPhotoUrls from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import type {SessionPhotoUrls} from '@components/SessionPhotoGallery/useSessionPhotoUrls';
import useNetwork from '@hooks/useNetwork';
import type {
  DrinkingSessionId,
  SessionPhotoId,
  SessionPhotos,
} from '@src/types/onyx';

const NO_PHOTOS: FeedPhoto[] = [];
const NO_URLS: ReadonlySet<string> = new Set();

type OwnSessionPhotos = {
  /**
   * The photos for the top of the page, oldest first: the ones on the session
   * that there is a url to show from, or whose url is still on its way. A
   * photo that is still uploading isn't one of them. Empty when the urls
   * can't be had, and the page then has the top of a session without photos.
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
 * A photo keeps its place on top while its url may still come. Once it can't
 * (the device is offline, or the request is over and brought none) the photo
 * is left out, so the page never stands with an empty block where a photo
 * should be: with none left it has the number under the name, and the photo
 * section says why. The urls are asked for again when the connection is back.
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
  const {photos: fetched, isLoading, refresh} = urls;
  const {isOffline} = useNetwork({onReconnect: refresh});
  // Whether the answer to the page's own request may still bring a url.
  const areUrlsOnTheirWay = isLoading && !isOffline;
  // Urls from Home's cards whose image wouldn't load on this page.
  const [deadUrls, setDeadUrls] = useState(NO_URLS);

  // The cards show the same photos, and keep what they fetch the same way.
  useEffect(() => {
    keepFetchedUrls(fetched);
  }, [fetched]);

  const pagePhotos = useMemo(
    () =>
      isOn && photos
        ? Object.entries(photos)
            .sort(([, a], [, b]) => a.added_at - b.added_at)
            .map(([id, photo]) => {
              const known = getKnownUrls(photo);
              const isKnownUsable = !!known && !deadUrls.has(known.url);
              return {
                id,
                photo,
                signed: fetched[id] ?? (isKnownUsable ? known : undefined),
              };
            })
            .filter(({signed}) => !!signed || areUrlsOnTheirWay)
        : NO_PHOTOS,
    [isOn, photos, fetched, deadUrls, areUrlsOnTheirWay],
  );

  // Each url that fails leads to one fresh fetch, so a broken photo can't
  // fetch in a loop, and a fresh url that expires later still gets its own.
  const failedUrls = useRef(new Set<string>());
  const onLoadError = useCallback(
    (photoId: SessionPhotoId) => {
      const url = fetched[photoId]?.url;
      if (!url) {
        // It was shown from a url one of Home's cards got, and the page's own
        // request is what replaces that. The url isn't tried again here.
        const photo = photos?.[photoId];
        const known = photo ? getKnownUrls(photo)?.url : undefined;
        if (known) {
          setDeadUrls(dead =>
            dead.has(known) ? dead : new Set(dead).add(known),
          );
        }
        return;
      }
      if (failedUrls.current.has(url)) {
        return;
      }
      failedUrls.current.add(url);
      refresh();
    },
    [fetched, photos, refresh],
  );

  return {photos: pagePhotos, urls: isOn ? urls : undefined, onLoadError};
}

export default useOwnSessionPhotos;
export type {OwnSessionPhotos};
