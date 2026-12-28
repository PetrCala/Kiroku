import React, {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import ConfirmModal from '@components/ConfirmModal';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PhotoViewerModal from '@components/PhotoViewerModal';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import {PressableWithFeedback} from '@components/Pressable';
import SessionNumberBlock from '@components/SessionNumberBlock';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import * as SessionPhotoActions from '@userActions/SessionPhoto';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {AnchorPosition} from '@src/styles';
import type {SessionPhotoId} from '@src/types/onyx';
import type {SessionPhotoViewerProps} from './types';

const CLOSE_ICON_SIZE = 18;
const MORE_ICON_SIZE = 16;

/** Between the number at the bottom and the safe area. */
const NUMBER_BOTTOM_GAP = 20;

/**
 * A session's photos full screen (docs/session-feed.md, 8.8): black in both
 * themes, one photo at a time fitted whole, swiped sideways to the next, pinched
 * or double tapped to zoom, and dragged down to close. Under the photo lies the
 * session's number and scale, as on the card it came from.
 *
 * "..." is about the photo on screen: the owner can remove it, a friend can
 * report it. Both are what tapping a gallery tile used to do.
 *
 * Whoever opens the viewer mounts it and unmounts it in `onClose`.
 */
function SessionPhotoViewer({
  photos,
  initialIndex,
  sessionId,
  ownerID,
  canRemove = true,
  numbers,
  onPhotoLoadError,
  onClose,
}: SessionPhotoViewerProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  const isOwnSession = !ownerID;
  const photoCount = photos.length;
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(initialIndex, 0), Math.max(photoCount - 1, 0)),
  );
  // A photo removed while the viewer is open may have been the last one.
  const currentIndex = Math.min(index, Math.max(photoCount - 1, 0));
  const currentPhoto = photos.at(currentIndex);
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<AnchorPosition>({
    horizontal: 0,
    vertical: 0,
  });
  const [photoPendingRemoval, setPhotoPendingRemoval] =
    useState<SessionPhotoId | null>(null);
  const moreButtonRef = useRef<View>(null);

  // Nothing left to show, after the last photo was removed.
  useEffect(() => {
    if (photoCount > 0) {
      return;
    }
    onClose();
  }, [photoCount, onClose]);

  const onMorePress = () => {
    // A phone shows the menu docked at the bottom, so it opens at once. A wide
    // screen hangs it under the button.
    setIsMenuVisible(true);
    moreButtonRef.current?.measureInWindow((x, y, width, height) =>
      setMenuAnchor({horizontal: x + width, vertical: y + height}),
    );
  };

  const reportPhoto = () => {
    if (!ownerID || !currentPhoto) {
      return;
    }
    // The report screen opens under the viewer, so the viewer goes first.
    onClose();
    Navigation.navigate(
      ROUTES.PROFILE_REPORT_USER.getRoute(ownerID, currentPhoto.path),
    );
  };

  // The user's own photos are removed from here, unless the session takes no
  // photo changes (a shared one). Then there is nothing to offer, and no menu.
  const ownMenuItems: PopoverMenuItem[] = canRemove
    ? [
        {
          text: translate('sessionPhotos.remove'),
          icon: KirokuIcons.Delete,
          iconFill: theme.icon,
          // Runs once the menu has closed: a phone won't present the
          // confirmation while the menu is still leaving.
          onSelected: () => setPhotoPendingRemoval(currentPhoto?.id ?? null),
        },
      ]
    : [];
  const menuItems: PopoverMenuItem[] = isOwnSession
    ? ownMenuItems
    : [
        {
          text: translate('sessionPhotos.report'),
          icon: KirokuIcons.Info,
          iconFill: theme.icon,
          onSelected: reportPhoto,
        },
      ];

  const onConfirmRemoval = () => {
    if (photoPendingRemoval) {
      SessionPhotoActions.deleteSessionPhoto(sessionId, photoPendingRemoval);
    }
    setPhotoPendingRemoval(null);
  };

  return (
    <PhotoViewerModal
      photos={photos}
      index={currentIndex}
      onIndexChange={setIndex}
      onPhotoLoadError={onPhotoLoadError}
      onClose={onClose}
      areKeysPaused={isMenuVisible || !!photoPendingRemoval}
      testID="session-photo-viewer"
      header={
        <View
          style={[
            styles.sessionPhotoViewerBar,
            StyleUtils.getMarginTop(insets.top),
          ]}>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={onClose}
            style={styles.iconTouchTarget}
            testID="session-photo-viewer-close">
            <Icon
              src={KirokuIcons.Close}
              width={CLOSE_ICON_SIZE}
              height={CLOSE_ICON_SIZE}
              fill={theme.white}
            />
          </PressableWithFeedback>
          {/* A single photo has no count. */}
          {photoCount > 1 ? (
            <Text
              style={[
                styles.textNormal,
                styles.textStrong,
                styles.textOnPhoto,
                styles.textAlignCenter,
                styles.flex1,
              ]}
              numberOfLines={1}
              testID="session-photo-viewer-count">
              {translate('sessionPhotos.viewer.count', {
                index: currentIndex + 1,
                count: photoCount,
              })}
            </Text>
          ) : (
            <View style={styles.flex1} />
          )}
          <View ref={moreButtonRef}>
            {menuItems.length > 0 ? (
              <PressableWithFeedback
                accessibilityLabel={translate('common.more')}
                accessibilityRole={CONST.ROLE.BUTTON}
                onPress={onMorePress}
                style={styles.iconTouchTarget}
                testID="session-photo-viewer-more">
                <Icon
                  src={KirokuIcons.ThreeDots}
                  width={MORE_ICON_SIZE}
                  height={MORE_ICON_SIZE}
                  fill={theme.white}
                />
              </PressableWithFeedback>
            ) : (
              <View style={styles.iconTouchTarget} />
            )}
          </View>
        </View>
      }
      footer={
        <View
          style={[
            styles.ph4,
            StyleUtils.getPaddingBottom(insets.bottom + NUMBER_BOTTOM_GAP),
          ]}>
          <SessionNumberBlock
            numbers={numbers}
            isOnPhoto
            scaleStyle={styles.sessionPhotoViewerScale}
          />
        </View>
      }>
      <PopoverMenu
        isVisible={isMenuVisible}
        onClose={() => setIsMenuVisible(false)}
        onItemSelected={() => setIsMenuVisible(false)}
        menuItems={menuItems}
        anchorPosition={menuAnchor}
        anchorAlignment={{
          horizontal: CONST.MODAL.ANCHOR_ORIGIN_HORIZONTAL.RIGHT,
          vertical: CONST.MODAL.ANCHOR_ORIGIN_VERTICAL.TOP,
        }}
        anchorRef={moreButtonRef}
      />
      <ConfirmModal
        isVisible={!!photoPendingRemoval}
        title={translate('sessionPhotos.remove')}
        prompt={translate('sessionPhotos.removePrompt')}
        confirmText={translate('common.delete')}
        cancelText={translate('common.cancel')}
        onConfirm={onConfirmRemoval}
        onCancel={() => setPhotoPendingRemoval(null)}
        danger
      />
    </PhotoViewerModal>
  );
}

SessionPhotoViewer.displayName = 'SessionPhotoViewer';

export default SessionPhotoViewer;
export type {
  SessionPhotoViewerPhoto,
  SessionPhotoViewerPlaceholder,
  SessionPhotoViewerProps,
} from './types';
