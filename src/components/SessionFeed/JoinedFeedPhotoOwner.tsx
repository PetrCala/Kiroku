import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {Profile} from '@src/types/onyx';

/** How dark the ground under it is, as the count's on the photos. */
const SCRIM_OPACITY = 0.72;

type JoinedFeedPhotoOwnerProps = {
  /** Whose photo it is, if the app knows them */
  profile: Profile | undefined;

  /** Whether it's the user's own */
  isOwn: boolean;

  /** What the name is found by */
  testID: string;
};

/**
 * Whose photo it is, among those of sessions had together
 * (docs/joined-sessions.md, 8.1): a face and a name on a dark ground. It lies
 * on the photo on a joint card, and over the number in the viewer.
 */
function JoinedFeedPhotoOwner({
  profile,
  isOwn,
  testID,
}: JoinedFeedPhotoOwnerProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View
      style={[
        styles.joinedFeedPhotoOwner,
        StyleUtils.getBackgroundColorWithOpacityStyle(
          theme.photoScrim,
          SCRIM_OPACITY,
        ),
      ]}>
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
        testID={testID}>
        {isOwn ? translate('common.you') : (profile?.display_name ?? '')}
      </Text>
    </View>
  );
}

JoinedFeedPhotoOwner.displayName = 'JoinedFeedPhotoOwner';

export default JoinedFeedPhotoOwner;
