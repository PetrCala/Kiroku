import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Log from '@libs/Log';
import type {SessionFeedItem} from '@libs/SessionFeed';
import * as SessionPhotoActions from '@userActions/SessionPhoto';
import type {DrinkingSessionId, SignedSessionPhotos} from '@src/types/onyx';
import {getKnownUrls, keepFetchedUrls} from './useFeedPhotos';
import type {FeedPhoto} from './useFeedPhotos';

/** A photo of a joint card, with the session it's from. */
type JoinedFeedPhoto = FeedPhoto & {part: SessionFeedItem};

type JoinedFeedPhotos = {
  /** Everybody's in one row, the oldest first */
  photos: JoinedFeedPhoto[];

  /** Get new urls if this one has expired, for when its image won't load */
  onLoadError: (photo: FeedPhoto) => void;
};

/**
 * The photos of sessions had together, with somewhere to show them from. The
 * same as `useFeedPhotos`, for several sessions: friends' photos come signed,
 * and each session's urls are asked for only when one of its own is missing or
 * too old. If that fails, the photos stay without a picture, as on every card.
 *
 * @param parts - the sessions, with photos or without
 */
function useJoinedFeedPhotos(parts: SessionFeedItem[]): JoinedFeedPhotos {
  const [drawnAt] = useState(() => Date.now());
  const [fetched, setFetched] = useState<SignedSessionPhotos>({});
  // How many times each session's urls ran out while the card was on screen.
  const [expiries, setExpiries] = useState<Record<DrinkingSessionId, number>>(
    {},
  );

  const known = useMemo(
    () =>
      parts
        .flatMap(part =>
          Object.entries(part.session.photos ?? {}).map(([id, photo]) => ({
            id,
            photo,
            part,
            signed: getKnownUrls(photo),
          })),
        )
        .sort((a, b) => a.photo.added_at - b.photo.added_at),
    [parts],
  );

  // What has been asked for: a session, the photos it had, and which try it was.
  const askedRef = useRef(new Set<string>());
  useEffect(() => {
    parts.forEach(({sessionId, ownerID, isOwn}) => {
      const photos = known.filter(({part}) => part.sessionId === sessionId);
      const expiryCount = expiries[sessionId] ?? 0;
      const needsUrls =
        expiryCount > 0 ||
        photos.some(({signed}) => !signed || signed.expires_at <= drawnAt);
      const request = [sessionId, expiryCount, ...photos.map(({id}) => id)];
      const requestKey = request.join();
      if (
        photos.length === 0 ||
        !needsUrls ||
        askedRef.current.has(requestKey)
      ) {
        return;
      }
      askedRef.current.add(requestKey);
      SessionPhotoActions.fetchSessionPhotoUrls(
        sessionId,
        isOwn ? undefined : ownerID,
      )
        .then(urls => {
          keepFetchedUrls(urls);
          setFetched(previous => ({...previous, ...urls}));
        })
        .catch((error: unknown) => {
          Log.warn('useJoinedFeedPhotos: could not load session photos', {
            error,
          });
        });
    });
  }, [parts, known, expiries, drawnAt]);

  const onLoadError = useCallback(
    ({id, signed}: FeedPhoto) => {
      const sessionId = known.find(photo => photo.id === id)?.part.sessionId;
      if (!sessionId || !signed || signed.expires_at > Date.now()) {
        return;
      }
      setExpiries(previous => ({
        ...previous,
        [sessionId]: (previous[sessionId] ?? 0) + 1,
      }));
    },
    [known],
  );

  return {
    photos: known.map(photo => ({
      ...photo,
      signed: fetched[photo.id] ?? photo.signed,
    })),
    onLoadError,
  };
}

export default useJoinedFeedPhotos;
export type {JoinedFeedPhoto};
