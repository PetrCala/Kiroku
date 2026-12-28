import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PhotoViewerModal from '@components/PhotoViewerModal';
import {PressableWithFeedback} from '@components/Pressable';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

const CLOSE_ICON_SIZE = 18;

/** A profile photo is square. Only the shape matters here, not the size. */
const PHOTO_SIZE = CONST.IMAGE_UPLOAD_PROFILE.avatar.OUTPUT_WIDTH;

type ProfilePhotoViewerProps = {
  /** The photo to show. */
  photoUrl: string;

  /** Closes the viewer. Whoever opens it unmounts it here. */
  onClose: () => void;
};

/**
 * A profile photo full screen, round as everywhere else, with the gestures a
 * session photo has: pinch or double tap to zoom, drag down to close.
 */
function ProfilePhotoViewer({photoUrl, onClose}: ProfilePhotoViewerProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();

  return (
    <PhotoViewerModal
      photos={[
        {
          id: photoUrl,
          // What the image cache files the photo under. The avatar behind the
          // viewer is cached by its url, so the viewer opens with it at once.
          path: photoUrl,
          w: PHOTO_SIZE,
          h: PHOTO_SIZE,
          url: photoUrl,
        },
      ]}
      index={0}
      onIndexChange={() => {}}
      onClose={onClose}
      accessibilityLabel={translate('profileScreen.profileImage')}
      loadErrorText={translate('profileScreen.photoLoadError')}
      // Its owner cropped it to a circle. The file has corners too, and whatever
      // is in them was left out on purpose.
      isRound
      testID="profile-photo-viewer"
      header={
        <View
          style={[styles.photoModalBar, StyleUtils.getMarginTop(insets.top)]}>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={onClose}
            style={styles.iconTouchTarget}
            testID="profile-photo-viewer-close">
            <Icon
              src={KirokuIcons.Close}
              width={CLOSE_ICON_SIZE}
              height={CLOSE_ICON_SIZE}
              fill={theme.white}
            />
          </PressableWithFeedback>
        </View>
      }
      // As tall as the bar above, so the photo sits in the middle of the screen.
      footer={
        <View
          style={[
            styles.photoModalBar,
            StyleUtils.getMarginBottom(insets.bottom),
          ]}
        />
      }
    />
  );
}

ProfilePhotoViewer.displayName = 'ProfilePhotoViewer';

export default ProfilePhotoViewer;
