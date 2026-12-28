import React, {useState} from 'react';
import type {ImageStyle, StyleProp, ViewStyle} from 'react-native';
import {StyleSheet, View} from 'react-native';
import {Image} from 'expo-image';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import * as KirokuIcons from './Icon/KirokuIcons';

type ProfileImageProps = {
  /**
   * The user's profile photo URL (`profile.photo_url`), or empty/undefined when
   * there is no photo. New avatars store a public bucket URL (set server-side by
   * the image-pipeline finalize step); legacy avatars store a token-based
   * Firebase download URL. Both load as-is.
   */
  photoUrl: string | null | undefined;
  style: StyleProp<ImageStyle>;
  /**
   * Called once the photo has loaded or failed to, never for a user without a
   * photo (there is nothing to wait for). Lets a list tell when its first
   * screenful of avatars is done.
   */
  onSettled?: () => void;
};

/**
 * A person's photo as a circle, or the person icon when they have none.
 *
 * The circle stays plain until the photo has loaded: a spinner in each one made
 * a list of people look busy, and most photos come from the cache anyway. A
 * photo that can't be loaded shows the icon, as if there were none.
 *
 * Image caching is delegated to expo-image's `cachePolicy`, so no client-side
 * resolution layer is needed.
 */
function ProfileImage({photoUrl, style, onSettled}: ProfileImageProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  // The photo that has loaded, and the one that couldn't be. Kept by url, so a
  // new photo starts over without a remount.
  const [loadedUrl, setLoadedUrl] = useState<string>();
  const [failedUrl, setFailedUrl] = useState<string>();
  // Without a connection a photo that isn't cached can't load. Coming back
  // online gives it another try.
  useNetwork({onReconnect: () => setFailedUrl(undefined)});
  const hasPhoto = !!photoUrl && failedUrl !== photoUrl;
  const isLoading = hasPhoto && loadedUrl !== photoUrl;

  return (
    <View style={[style as StyleProp<ViewStyle>, styles.overflowHidden]}>
      {hasPhoto ? (
        <Image
          source={{uri: photoUrl}}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
          style={StyleSheet.absoluteFill}
          onLoad={() => {
            setLoadedUrl(photoUrl);
            onSettled?.();
          }}
          onError={() => {
            setFailedUrl(photoUrl);
            onSettled?.();
          }}
        />
      ) : (
        <Image
          source={KirokuIcons.UserIcon}
          contentFit="cover"
          tintColor={theme.icon}
          style={StyleSheet.absoluteFill}
        />
      )}
      {/* Over the photo rather than behind it: a list reuses its rows, and the
          image keeps showing the last person until the next photo is in. */}
      {isLoading ? (
        <View
          style={[StyleSheet.absoluteFill, styles.cardSoftBG]}
          testID="profile-image-loading"
        />
      ) : null}
    </View>
  );
}

export default ProfileImage;
