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
  SignedSessionPhotos,
} from '@src/types/onyx';

const NO_PHOTOS: FeedPhoto[] = [];
const NONE: ReadonlySet<string> = new Set();

type OwnSessionPhotos = {
  /**
   * The photos for the top of the page, oldest first: the ones on the session
   * that there is a url to show from, or whose url is still on its way. A
   * photo that is still uploading isn't one of them, and neither is one that
   * won't load. Empty when there's none to show, and the page then has the top
   * of a session without photos.
   */
  photos: FeedPhoto[];

  /**
   * Their urls as fetched, for the photo section further down, so the page
   * asks for them once. The last ones that came, when asking again failed: the
   * section then keeps its tiles and has no error to show. `undefined` while
   * this is off: the section then asks for itself, as it always did.
   */
  urls: SessionPhotoUrls | undefined;

  /** A photo on top wouldn't load: get new urls, once for each photo */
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
 * A photo whose image won't load gets one fresh url. The server signs a url
 * without looking whether the file is there, so asking for as long as they fail
 * would never end for a photo whose file is gone. When the fresh one fails too,
 * the photo is left out the same way, until the connection has been away and is
 * back. When the request for it fails, only that photo goes: the others, and the
 * photo section, keep the urls they had.
 *
 * @param isOn Whether the page has a photo on top at all. Off, nothing is
 * fetched here.
 */
function useOwnSessionPhotos(
  sessionId: DrinkingSessionId,
  photos: SessionPhotos | undefined,
  isOn: boolean,
): OwnSessionPhotos {
  const answer = useSessionPhotoUrls(isOn ? sessionId : undefined, photos);
  const {isLoading, hasError, refresh} = answer;
  // The last urls that came for the photos the session has now. Loading means
  // the photos have changed, and then there are none to fall back on.
  const [lastUrls, setLastUrls] = useState<SignedSessionPhotos>();
  let keptUrls: SignedSessionPhotos | undefined;
  if (isOn && !isLoading) {
    keptUrls = hasError ? lastUrls : answer.photos;
  }
  // Adjusted during render (React's pattern for state that follows props), so
  // no frame shows the photos gone.
  if (keptUrls !== lastUrls) {
    setLastUrls(keptUrls);
  }
  const hasRefetchFailed = hasError && !!keptUrls;
  const fetched = keptUrls ?? answer.photos;
  // Urls whose image wouldn't load on this page.
  const [deadUrls, setDeadUrls] = useState(NONE);
  // Photos that wouldn't load from their fresh url either.
  const [brokenPhotos, setBrokenPhotos] = useState(NONE);
  const {isOffline} = useNetwork({
    onReconnect: () => {
      // It may have been the connection, so each is tried once more.
      setBrokenPhotos(NONE);
      refresh();
    },
  });
  // Whether the answer to the page's own request may still bring a url.
  const areUrlsOnTheirWay = isLoading && !isOffline;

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
              const own = fetched[id];
              // A url that failed holds the photo's place while a fresh one may
              // come, and no longer.
              const isOwnUsable =
                !!own && !(hasRefetchFailed && deadUrls.has(own.url));
              const known = getKnownUrls(photo);
              const isKnownUsable = !!known && !deadUrls.has(known.url);
              const otherUrls = isKnownUsable ? known : undefined;
              return {id, photo, signed: isOwnUsable ? own : otherUrls};
            })
            .filter(
              ({id, signed}) =>
                !brokenPhotos.has(id) && (!!signed || areUrlsOnTheirWay),
            )
        : NO_PHOTOS,
    [
      isOn,
      photos,
      fetched,
      hasRefetchFailed,
      deadUrls,
      brokenPhotos,
      areUrlsOnTheirWay,
    ],
  );

  // A url can fail in two places at once, the top and the viewer over it, and
  // counts once.
  const failedUrls = useRef(new Set<string>());
  // Photos that have had their one fresh fetch.
  const refetchedPhotos = useRef(new Set<SessionPhotoId>());
  const onLoadError = useCallback(
    (photoId: SessionPhotoId) => {
      const url = pagePhotos.find(({id}) => id === photoId)?.signed?.url;
      if (!url || failedUrls.current.has(url)) {
        return;
      }
      failedUrls.current.add(url);
      setDeadUrls(dead => new Set(dead).add(url));
      if (url !== fetched[photoId]?.url) {
        // It was shown from a url one of Home's cards got, and the page's own
        // request is what replaces that.
        return;
      }
      if (refetchedPhotos.current.has(photoId)) {
        setBrokenPhotos(broken => new Set(broken).add(photoId));
        return;
      }
      refetchedPhotos.current.add(photoId);
      refresh();
    },
    [pagePhotos, fetched, refresh],
  );

  const urls = hasRefetchFailed
    ? {...answer, photos: fetched, hasError: false}
    : answer;

  return {photos: pagePhotos, urls: isOn ? urls : undefined, onLoadError};
}

export default useOwnSessionPhotos;
export type {OwnSessionPhotos};
