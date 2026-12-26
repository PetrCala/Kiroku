import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {JoinedSessionId} from '@src/types/onyx';
import type {FeedPerson} from './getFeedPerson';
import JoinedFeedPhotoViewer from './JoinedFeedPhotoViewer';
import SessionFeedPhotoPager from './SessionFeedPhotoPager';
import SessionPhotoDots from './SessionPhotoDots';
import useJoinedFeedPhotos from './useJoinedFeedPhotos';

/** How dark what lies on the photos is, as the count. */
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
 * of the number each says whose it is. A tap opens the viewer on that person's
 * photos.
 *
 * To a screen reader they aren't there: a row leads to that person's session,
 * and the photos are on its page.
 */
function JoinedFeedPhotos({joinedID, people, now}: JoinedFeedPhotosProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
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
                <View style={[styles.joinedFeedPhotoOwner, scrim]}>
                  <ProfileImage
                    photoUrl={profile?.photo_url}
                    style={styles.avatarSubscript}
                  />
                  <Text
                    style={[
                      styles.textLabel,
                      styles.textStrong,
                      styles.textOnPhoto,
                      styles.flexShrink1,
                    ]}
                    numberOfLines={1}
                    testID={`session-feed-joint-photo-owner-${joinedID}`}>
                    {isOwn
                      ? translate('common.you')
                      : (profile?.display_name ?? '')}
                  </Text>
                </View>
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
        renderViewer={({photo, placeholders, onClose}) => {
          const person = findPerson(photo.part.sessionId);
          return (
            !!person && (
              <JoinedFeedPhotoViewer
                photo={photo}
                person={person}
                photos={photos}
                placeholders={placeholders}
                now={now}
                onLoadError={onLoadError}
                onClose={onClose}
              />
            )
          );
        }}
      />
    </View>
  );
}

JoinedFeedPhotos.displayName = 'JoinedFeedPhotos';

export default JoinedFeedPhotos;
