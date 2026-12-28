import {View} from 'react-native';
import {useFirebase} from '@src/context/global/FirebaseContext';
import ProfilePhoto from '@components/ProfilePhoto';
import {SupporterBadgeForUser} from '@components/SupporterBadge';
import type {Profile} from '@src/types/onyx';
import useThemeStyles from '@hooks/useThemeStyles';
import Text from '@components/Text';

type ProfileOverviewProps = {
  userID: string;
  profileData: Profile;
};

function ProfileOverview({userID, profileData}: ProfileOverviewProps) {
  const {auth} = useFirebase();
  const styles = useThemeStyles();
  const user = auth.currentUser;

  return (
    <View style={[styles.flexColumn, styles.alignItemsCenter, styles.p1]}>
      <ProfilePhoto
        key={`${userID}-profile-photo`}
        photoUrl={profileData.photo_url}
        isOwn={user?.uid === userID}
      />
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.mt2,
          styles.p1,
        ]}>
        <Text
          style={[
            styles.textLarge,
            styles.textStrong,
            styles.textAlignCenter,
            styles.flexShrink1,
          ]}
          numberOfLines={1}
          ellipsizeMode="tail">
          {profileData.display_name}
        </Text>
        <View style={styles.ml1}>
          <SupporterBadgeForUser userID={userID} size="medium" isPressable />
        </View>
      </View>
    </View>
  );
}

export default ProfileOverview;
