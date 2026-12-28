import {Image} from 'expo-image';
import React, {useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import showAlert from '@components/Alert';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PhotoSourceMenu from '@components/PhotoSourceMenu';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as PhotoPicker from '@libs/PhotoPicker';
import type {PickResult} from '@libs/PhotoPicker/types';
import variables from '@styles/variables';
import {uploadProfilePhoto} from '@userActions/ProfilePhoto';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import type {AnchorPosition} from '@src/styles';
import ProfilePhotoViewer from './ProfilePhotoViewer';

const KIND = CONST.IMAGE_UPLOAD_KIND.AVATAR;

/** The change button is smaller than a finger needs, so it takes touches this far around it. */
const CHANGE_BUTTON_HIT_SLOP = 6;

type ProfilePhotoProps = {
  /** The person's photo (`profile.photo_url`), if they have one. */
  photoUrl: string | undefined;

  /** Whether it's the signed-in user's own, which they can change here. */
  isOwn: boolean;
};

/** A new photo on its way to the server. */
type Upload = {
  /** The photo it replaces. */
  replacedUrl: string | undefined;

  /** The new photo on this device, once it's cropped. */
  previewUri?: string;

  isRunning: boolean;

  /** Whether the stored photo has loaded, so the preview can go. */
  isStoredPhotoLoaded: boolean;
};

/**
 * The large photo at the top of a profile. A tap opens it full screen.
 *
 * On the user's own profile the camera button changes it. The new photo takes
 * the old one's place as soon as it's picked, dimmed while it uploads, and
 * stays until the stored one has loaded from the server, so the photo never
 * blinks. When the upload fails, the old photo comes back and an alert says so.
 */
function ProfilePhoto({photoUrl, isOwn}: ProfilePhotoProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const [upload, setUpload] = useState<Upload | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<AnchorPosition>({
    horizontal: 0,
    vertical: 0,
  });
  const changeButtonRef = useRef<View>(null);
  const isUploading = !!upload?.isRunning;

  const changePhoto = (pick: () => Promise<PickResult>) => {
    pick()
      .then(({photos}) => {
        const picked = photos.at(0);
        if (!picked) {
          return undefined;
        }
        setUpload({
          replacedUrl: photoUrl,
          isRunning: true,
          isStoredPhotoLoaded: false,
        });
        return uploadProfilePhoto(picked, previewUri =>
          setUpload(current => current && {...current, previewUri}),
        ).then(
          () =>
            setUpload(current =>
              !current || current.isStoredPhotoLoaded
                ? null
                : {...current, isRunning: false},
            ),
          (error: unknown) => {
            setUpload(null);
            ErrorUtils.raiseAppError(ERRORS.IMAGE_UPLOAD.UPLOAD_FAILED, error);
          },
        );
      })
      .catch((error: unknown) =>
        ErrorUtils.raiseAppError(ERRORS.IMAGE_UPLOAD.CHOICE_FAILED, error),
      );
  };

  const takePhoto = () => changePhoto(() => PhotoPicker.takePhoto(KIND));

  const chooseFromLibrary = () =>
    changePhoto(() => PhotoPicker.pickFromLibrary({kind: KIND, limit: 1}));

  // The stored photo and the upload's end can arrive in either order. Whichever
  // is second takes the preview away.
  const onPhotoSettled = () =>
    setUpload(current => {
      if (!current || photoUrl === current.replacedUrl) {
        return current;
      }
      return current.isRunning ? {...current, isStoredPhotoLoaded: true} : null;
    });

  const onChangePress = () => {
    // The photo goes straight to the bucket, which the offline request queue
    // can't put off. So it's said before anything is picked.
    if (isOffline) {
      showAlert(
        translate('common.youAppearToBeOffline'),
        translate('common.thisFeatureRequiresInternet'),
      );
      return;
    }
    // Without a camera to offer there is nothing to choose between.
    if (!PhotoPicker.canTakePhoto()) {
      chooseFromLibrary();
      return;
    }
    // A phone shows the menu docked at the bottom, so it opens at once. A wide
    // screen hangs it under the button.
    setIsMenuVisible(true);
    changeButtonRef.current?.measureInWindow((x, y, width, height) =>
      setMenuAnchor({horizontal: x, vertical: y + height}),
    );
  };

  const photo = (
    <>
      <ProfileImage
        photoUrl={photoUrl}
        style={styles.avatarXLarge}
        onSettled={onPhotoSettled}
      />
      {upload ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.avatarXLarge,
            styles.overflowHidden,
          ]}
          testID="profile-photo-upload">
          {upload.previewUri ? (
            <Image
              source={{uri: upload.previewUri}}
              contentFit="cover"
              style={StyleSheet.absoluteFill}
              accessibilityIgnoresInvertColors
              testID="profile-photo-preview"
            />
          ) : null}
          {isUploading ? (
            <>
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.appBG,
                  styles.sessionPhotoUploadScrim,
                ]}
              />
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.alignItemsCenter,
                  styles.justifyContentCenter,
                ]}>
                <ActivityIndicator size="small" color={theme.spinner} />
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </>
  );

  // Somebody else's missing photo has nothing to open. One's own is what a tap
  // on it adds.
  const onPhotoPress = photoUrl ? () => setIsViewerOpen(true) : onChangePress;
  const isPressable = !!photoUrl || isOwn;

  return (
    <View>
      {isPressable ? (
        <PressableWithFeedback
          accessibilityLabel={
            photoUrl
              ? translate('profileScreen.profileImage')
              : translate('imageUpload.chooseProfilePicture')
          }
          accessibilityRole={CONST.ROLE.BUTTON}
          accessibilityState={{busy: isUploading}}
          interactive={!upload}
          onPress={onPhotoPress}
          style={styles.avatarXLarge}
          testID="profile-photo">
          {photo}
        </PressableWithFeedback>
      ) : (
        photo
      )}
      {isOwn ? (
        <View ref={changeButtonRef} style={styles.profilePhotoChange}>
          <PressableWithFeedback
            accessibilityLabel={translate('imageUpload.chooseProfilePicture')}
            accessibilityRole={CONST.ROLE.BUTTON}
            disabled={isUploading}
            hitSlop={CHANGE_BUTTON_HIT_SLOP}
            onPress={onChangePress}
            style={styles.profilePhotoChangeButton}
            testID="profile-photo-change">
            <Icon
              src={KirokuIcons.Camera}
              width={variables.iconSizeSmall}
              height={variables.iconSizeSmall}
              fill={theme.text}
            />
          </PressableWithFeedback>
        </View>
      ) : null}
      <PhotoSourceMenu
        isVisible={isMenuVisible}
        onClose={() => setIsMenuVisible(false)}
        anchorPosition={menuAnchor}
        anchorRef={changeButtonRef}
        opensOnTap={PhotoPicker.mustOpenOnTap()}
        onTakePhoto={takePhoto}
        onChooseFromLibrary={chooseFromLibrary}
      />
      {isViewerOpen && photoUrl ? (
        <ProfilePhotoViewer
          photoUrl={photoUrl}
          onClose={() => setIsViewerOpen(false)}
        />
      ) : null}
    </View>
  );
}

ProfilePhoto.displayName = 'ProfilePhoto';

export default ProfilePhoto;
