import React from 'react';
import {View} from 'react-native';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import ProfileImage from './ProfileImage';

/** The ring that keeps two overlapping photos apart. */
const RING_WIDTH = 2;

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
  const theme = useTheme();
  const styles = useThemeStyles();
  return (
    <View style={styles.flexRow}>
      {avatars.map(({id, photoUrl}, index) => (
        <View
          key={id}
          style={{
            marginLeft: index === 0 ? 0 : -overlap,
            zIndex: avatars.length - index,
            borderRadius: size / 2 + RING_WIDTH,
            borderWidth: RING_WIDTH,
            borderColor: ringColor,
            backgroundColor: theme.buttonDefaultBG,
            overflow: 'hidden',
          }}>
          <ProfileImage
            photoUrl={photoUrl}
            style={{width: size, height: size, borderRadius: size / 2}}
          />
        </View>
      ))}
    </View>
  );
}

StackedAvatars.displayName = 'StackedAvatars';

export default StackedAvatars;
export type {StackedAvatar};
