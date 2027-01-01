import React from 'react';
import {View} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {JoinedSessionId} from '@src/types/onyx';
import type {FeedPerson} from './getFeedPerson';
import JoinedFeedPhotoOwner from './JoinedFeedPhotoOwner';
import JoinedFeedPhotoViewer from './JoinedFeedPhotoViewer';
import SessionFeedPhotoPager from './SessionFeedPhotoPager';
import SessionPhotoDots from './SessionPhotoDots';
import useJoinedFeedPhotos from './useJoinedFeedPhotos';

/** How dark the ground under the dots is, as the count's. */
const SCRIM_OPACITY = 0.72;

type JoinedFeedPhotosProps = {
  joinedID: JoinedSessionId;

  /** Everybody on the card, at least one of them with a photo */
  people: FeedPerson[];

  now: number;
};

/**
 * The photos of sessions had together, in one row to swipe through
 * (docs/joined-sessions.md, 8.1): the same as on any card, except that instead
 * of the number each says whose it is. A tap opens the viewer on that photo,
 * with everybody's to swipe through as here.
 *
 * To a screen reader they aren't there: a row leads to that person's session,
 * and the photos are on its page.
 */
function JoinedFeedPhotos({joinedID, people, now}: JoinedFeedPhotosProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {photos, onLoadError} = useJoinedFeedPhotos(
    people.map(({item}) => item),
  );
  const scrim = StyleUtils.getBackgroundColorWithOpacityStyle(
    theme.photoScrim,
    SCRIM_OPACITY,
  );
  const findPerson = (sessionId: string) =>
    people.find(({item}) => item.sessionId === sessionId);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden>
      <SessionFeedPhotoPager
        cardId={joinedID}
        photos={photos}
        onLoadError={onLoadError}
        renderOnPhoto={current => {
          const {isOwn, sessionId} = photos[current].part;
          const profile = findPerson(sessionId)?.profile;
          return (
            <View
              style={[styles.joinedFeedPhotoFooter, styles.pointerEventsNone]}>
              <View style={styles.joinedFeedPhotoFooterSide}>
                <JoinedFeedPhotoOwner
                  profile={profile}
                  isOwn={isOwn}
                  testID={`session-feed-joint-photo-owner-${joinedID}`}
                />
              </View>
              <SessionPhotoDots
                count={photos.length}
                current={current}
                style={[styles.joinedFeedPhotoDots, scrim]}
                testID={`session-feed-photo-dots-${joinedID}`}
              />
              <View style={styles.joinedFeedPhotoFooterSide} />
            </View>
          );
        }}
        renderViewer={({photo, index, placeholders, onClose}) => (
          <JoinedFeedPhotoViewer
            photo={photo}
            index={index}
            people={people}
            photos={photos}
            placeholders={placeholders}
            now={now}
            onLoadError={onLoadError}
            onClose={onClose}
          />
        )}
      />
    </View>
  );
}

JoinedFeedPhotos.displayName = 'JoinedFeedPhotos';

export default JoinedFeedPhotos;
