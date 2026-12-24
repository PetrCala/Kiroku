import React from 'react';
import {View} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import ProfileImage from './ProfileImage';

type StackedAvatar = {
  /** Who it is, or anything else that's stable and unique in the stack */
  id: string;

  /** Their photo. Without one the default picture shows */
  photoUrl: string | undefined;
};

type StackedAvatarsProps = {
  /** The people, first on top. The caller cuts the list to what fits */
  avatars: StackedAvatar[];

  /** The width of one photo, without its ring */
  size: number;

  /** How far each photo tucks under the one before it */
  overlap: number;

  /** The colour behind the stack, which the rings take */
  ringColor: string;
};

/**
 * A few people as overlapping round photos, each tucked under the one before
 * and ringed in the background's colour so the overlap reads. Each sits on a
 * filled disc, so somebody without a photo still shows as a round one.
 */
function StackedAvatars({
  avatars,
  size,
  overlap,
  ringColor,
}: StackedAvatarsProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  return (
    <View style={styles.flexRow}>
      {avatars.map(({id, photoUrl}, index) => (
        <View
          key={id}
          style={[
            styles.stackedAvatar,
            styles.stackedAvatarRing(size, ringColor),
            StyleUtils.getOverlappingItemStyle(index, avatars.length, overlap),
          ]}>
          <ProfileImage
            photoUrl={photoUrl}
            style={StyleUtils.getCircleStyle(size)}
          />
        </View>
      ))}
    </View>
  );
}

StackedAvatars.displayName = 'StackedAvatars';

export default StackedAvatars;
export type {StackedAvatar};
