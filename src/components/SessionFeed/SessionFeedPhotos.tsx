import React from 'react';
import SessionNumberBlock from '@components/SessionNumberBlock';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {DrinkingSessionId, SessionPhotos} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import SessionFeedPhotoPager from './SessionFeedPhotoPager';
import SessionFeedPhotoShade from './SessionFeedPhotoShade';
import SessionPhotoDots from './SessionPhotoDots';
import useFeedPhotos from './useFeedPhotos';

type SessionFeedPhotosProps = {
  sessionId: DrinkingSessionId;

  /** The session's photos, at least one */
  photos: SessionPhotos;

  /** The session's owner, or nothing when it's the user's own */
  ownerID?: UserID;

  /**
   * Whether the user's own photos can be removed from the viewer. Not on a
   * shared session, which takes no photo changes yet. Defaults to true.
   */
  canRemove?: boolean;

  /** What lies on the photo, and on the viewer a tap opens */
  numbers: SessionNumbers;
};

/**
 * A card's photos over its full width, with the number on them
 * (docs/session-feed.md, 8.4), the oldest first. Several swipe sideways in
 * place, with a count and dots that say so before anyone swipes. A tap opens
 * the one tapped in the viewer (8.8).
 */
function SessionFeedPhotos({
  sessionId,
  photos: sessionPhotos,
  ownerID,
  canRemove = true,
  numbers,
}: SessionFeedPhotosProps) {
  const styles = useThemeStyles();
  const {photos, onLoadError} = useFeedPhotos(
    sessionId,
    sessionPhotos,
    ownerID,
  );

  return (
    <SessionFeedPhotoPager
      cardId={sessionId}
      photos={photos}
      onLoadError={onLoadError}
      renderOnPhoto={current => (
        <SessionFeedPhotoShade testID={`session-feed-photo-shade-${sessionId}`}>
          <SessionPhotoDots
            count={photos.length}
            current={current}
            testID={`session-feed-photo-dots-${sessionId}`}
          />
          <SessionNumberBlock
            numbers={numbers}
            isOnPhoto
            rowStyle={styles.ph3}
            // Closer than on a plain card, where the number has only text above it.
            scaleStyle={styles.mt1Half}
            cardRadius={styles.sessionFeedCard.borderRadius}
          />
        </SessionFeedPhotoShade>
      )}
      renderViewer={({index, placeholders, onClose}) => (
        <SessionPhotoViewer
          photos={photos.map(({id, photo, signed}) => ({
            id,
            path: photo.path,
            w: photo.w,
            h: photo.h,
            url: signed?.url,
            placeholder: placeholders[id],
          }))}
          initialIndex={index}
          sessionId={sessionId}
          ownerID={ownerID}
          canRemove={canRemove}
          numbers={numbers}
          onPhotoLoadError={photoId => {
            const failed = photos.find(({id}) => id === photoId);
            if (failed) {
              onLoadError(failed);
            }
          }}
          onClose={onClose}
        />
      )}
    />
  );
}

SessionFeedPhotos.displayName = 'SessionFeedPhotos';

export default SessionFeedPhotos;
