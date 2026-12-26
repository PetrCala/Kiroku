import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import useThemeStyles from '@hooks/useThemeStyles';
import type {FeedPerson} from './getFeedPerson';

const MAX_FACES = 3;

type JoinedFeedFacesProps = {
  /** Everybody on the card, in its order */
  people: FeedPerson[];
};

/** Up to three faces of the people on a joint card, each over the one before. */
function JoinedFeedFaces({people}: JoinedFeedFacesProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.joinedFeedFaces}>
      {people.slice(0, MAX_FACES).map(({item, profile}, index) => (
        <View
          key={item.ownerID}
          style={[
            styles.joinedFeedFace,
            index > 0 && styles.joinedFeedFaceOver,
          ]}
          testID="session-feed-joint-face">
          <ProfileImage
            photoUrl={profile?.photo_url}
            style={styles.avatarSmallNormal}
          />
        </View>
      ))}
    </View>
  );
}

JoinedFeedFaces.displayName = 'JoinedFeedFaces';

export default JoinedFeedFaces;
