import React, {useState} from 'react';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import useResolvedPalette from '@hooks/useResolvedPalette';
import {getJoinedSessionNumbers} from '@libs/SessionNumbers';
import {isSharedSession} from '@libs/SharedSessionUtils';
import type {FeedPerson} from './getFeedPerson';
import JoinedFeedPhotoOwner from './JoinedFeedPhotoOwner';
import type {OpenPhotoViewer} from './SessionFeedPhotoPager';
import type {JoinedFeedPhoto} from './useJoinedFeedPhotos';

type JoinedFeedPhotoViewerProps = OpenPhotoViewer<JoinedFeedPhoto> & {
  /** Everybody on the card */
  people: FeedPerson[];

  /** Everybody's photos on the card, as its row of them has them */
  photos: JoinedFeedPhoto[];

  now: number;

  /** Called when a photo's own file won't load */
  onLoadError: (photo: JoinedFeedPhoto) => void;
};

/**
 * The viewer over a photo of a joint card: everybody's photos, as the card's
 * own row has them, opened at the one that was tapped. Under each lies whose
 * it is and that person's number, and what can be done to it is what can be on
 * their session: the user's own is theirs to remove, a friend's to report.
 */
function JoinedFeedPhotoViewer({
  photo: opened,
  index: openedIndex,
  people,
  photos,
  placeholders,
  now,
  onLoadError,
  onClose,
}: JoinedFeedPhotoViewerProps) {
  // The place of the photo on screen, which the viewer tells of.
  const [index, setIndex] = useState(openedIndex);
  // As the viewer does it: a photo removed while it's open may have been the
  // last one. With none left the viewer closes, and until then it's about the
  // one it opened at.
  const {part} =
    photos.at(Math.min(index, Math.max(photos.length - 1, 0))) ?? opened;
  const {ownerID, sessionId, session, isOwn} = part;
  const person = people.find(({item}) => item.sessionId === sessionId);
  const palette = useResolvedPalette(person?.preferences);

  return (
    <SessionPhotoViewer
      photos={photos.map(({id, photo, signed}) => ({
        id,
        path: photo.path,
        w: photo.w,
        h: photo.h,
        url: signed?.url,
        placeholder: placeholders[id],
      }))}
      initialIndex={openedIndex}
      onIndexChange={setIndex}
      sessionId={sessionId}
      ownerID={isOwn ? undefined : ownerID}
      canRemove={!isSharedSession(session)}
      numbers={getJoinedSessionNumbers(session, {
        preferences: person?.preferences,
        palette,
        ownerID,
        now,
      })}
      owner={
        <JoinedFeedPhotoOwner
          profile={person?.profile}
          isOwn={isOwn}
          testID="session-photo-viewer-owner"
        />
      }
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
