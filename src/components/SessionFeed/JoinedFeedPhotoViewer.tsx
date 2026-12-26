import React from 'react';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import useResolvedPalette from '@hooks/useResolvedPalette';
import {getSessionNumbers} from '@libs/SessionNumbers';
import {isSharedSession} from '@libs/SharedSessionUtils';
import type {FeedPerson} from './getFeedPerson';
import type {OpenPhotoViewer} from './SessionFeedPhotoPager';
import type {JoinedFeedPhoto} from './useJoinedFeedPhotos';

type JoinedFeedPhotoViewerProps = Omit<
  OpenPhotoViewer<JoinedFeedPhoto>,
  'index'
> & {
  /** Whose photo was tapped */
  person: FeedPerson;

  /** Everybody's photos on the card */
  photos: JoinedFeedPhoto[];

  now: number;

  /** Called when a photo's own file won't load */
  onLoadError: (photo: JoinedFeedPhoto) => void;
};

/**
 * The viewer over a photo of a joint card: that person's photos with their
 * number under them, as it opens from a card of their own. The number, and what
 * can be done to a photo, belong to one session.
 */
function JoinedFeedPhotoViewer({
  photo: opened,
  person,
  photos,
  placeholders,
  now,
  onLoadError,
  onClose,
}: JoinedFeedPhotoViewerProps) {
  const {item, preferences} = person;
  const {ownerID, sessionId, session, isOwn} = item;
  const palette = useResolvedPalette(preferences);
  const ownPhotos = photos.filter(({part}) => part.sessionId === sessionId);

  return (
    <SessionPhotoViewer
      photos={ownPhotos.map(({id, photo, signed}) => ({
        id,
        path: photo.path,
        w: photo.w,
        h: photo.h,
        url: signed?.url,
        placeholder: placeholders[id],
      }))}
      initialIndex={ownPhotos.findIndex(({id}) => id === opened.id)}
      sessionId={sessionId}
      ownerID={isOwn ? undefined : ownerID}
      canRemove={!isSharedSession(session)}
      numbers={getSessionNumbers(session, {
        preferences,
        palette,
        ownerID,
        now,
      })}
      onPhotoLoadError={photoId => {
        const failed = photos.find(({id}) => id === photoId);
        if (failed) {
          onLoadError(failed);
        }
      }}
      onClose={onClose}
    />
  );
}

JoinedFeedPhotoViewer.displayName = 'JoinedFeedPhotoViewer';

export default JoinedFeedPhotoViewer;
