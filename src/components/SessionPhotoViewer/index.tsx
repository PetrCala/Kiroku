import React, {useEffect, useRef, useState} from 'react';
import type {LayoutChangeEvent} from 'react-native';
// The viewer covers everything, the app's own screens and modals included, and
// draws its own close button, so it takes React Native's modal directly.
import {Modal, StyleSheet, View} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import ConfirmModal from '@components/ConfirmModal';
import CustomStatusBarAndBackground from '@components/CustomStatusBarAndBackground';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import {PressableWithFeedback} from '@components/Pressable';
import SessionNumberBlock from '@components/SessionNumberBlock';
import Text from '@components/Text';
import ThemeProvider from '@components/ThemeProvider';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import getPlatform from '@libs/getPlatform';
import Navigation from '@libs/Navigation/Navigation';
import * as SessionPhotoActions from '@userActions/SessionPhoto';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {AnchorPosition} from '@src/styles';
import type {SessionPhotoId} from '@src/types/onyx';
import SessionPhotoViewerStage from './SessionPhotoViewerStage';
import type {SessionPhotoViewerProps} from './types';

/** The bar at the top: close, the count and "...". */
const BAR_HEIGHT = 56;
const BAR_INSET = 8;
const BUTTON_SIZE = 44;
const CLOSE_ICON_SIZE = 18;
const MORE_ICON_SIZE = 16;

/** The number at the bottom, inset from the edges and from the safe area. */
const NUMBER_INSET = 16;
const NUMBER_BOTTOM_GAP = 20;
const SCALE_GAP = 8;
const SCALE_RADIUS = 3;

const viewerStyles = StyleSheet.create({
  bar: {
    height: BAR_HEIGHT,
    paddingHorizontal: BAR_INSET,
    flexDirection: 'row',
    alignItems: 'center',
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: {
    flex: 1,
    textAlign: 'center',
  },
  numbers: {
    paddingHorizontal: NUMBER_INSET,
  },
  scale: {
    marginTop: SCALE_GAP,
    borderRadius: SCALE_RADIUS,
    overflow: 'hidden',
  },
});

/**
 * A session's photos full screen (docs/session-feed.md, 8.8): black in both
 * themes, one photo at a time fitted whole, swiped sideways to the next, pinched
 * or double tapped to zoom, and dragged down to close. Under the photo lies the
 * session's number and scale, as on the card it came from.
 *
 * "..." is about the photo on screen: the owner can remove it, a friend can
 * report it. Both are what tapping a gallery tile used to do.
 *
 * Whoever opens the viewer mounts it and unmounts it in `onClose`. It renders
 * its own menu and confirmation inside its modal, because a phone shows one
 * modal on top of another only when the second is presented from the first.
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
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  const {windowWidth, windowHeight} = useWindowDimensions();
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
  // Set when a drag down is let go of to close. The photo then flies off and
  // the viewer fades out by itself, so on iOS the modal goes without a fade of
  // its own: until that fade ended, the modal kept every touch, and the screen
  // underneath wouldn't scroll for a moment after the photo had gone. The
  // photo takes at least 100 ms to fly off, so the change reaches the modal
  // before it's closed. Android would build a new dialog for the change, so it
  // keeps its fade.
  const [isDraggedAway, setIsDraggedAway] = useState(false);
  const shouldSkipCloseFade =
    isDraggedAway && getPlatform() === CONST.PLATFORM.IOS;
  // Until the stage has measured itself, it assumes the whole window.
  const [stageSize, setStageSize] = useState({
    width: windowWidth,
    height: windowHeight,
  });

  // Nothing left to show, after the last photo was removed.
  useEffect(() => {
    if (photoCount > 0) {
      return;
    }
    onClose();
  }, [photoCount, onClose]);

  const onStageLayout = ({nativeEvent}: LayoutChangeEvent) => {
    const {width, height} = nativeEvent.layout;
    setStageSize(previous =>
      previous.width === width && previous.height === height
        ? previous
        : {width, height},
    );
  };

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
    <Modal
      visible
      transparent
      animationType={shouldSkipCloseFade ? 'none' : 'fade'}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down']}
      onRequestClose={onClose}
      testID="session-photo-viewer">
      {/* The photo is dark behind the status bar in both themes. */}
      <ThemeProvider theme={CONST.THEME.DARK}>
        <CustomStatusBarAndBackground isNested />
      </ThemeProvider>
      <GestureHandlerRootView style={styles.flex1}>
        <SessionPhotoViewerStage
          photos={photos}
          index={currentIndex}
          stageSize={stageSize}
          onStageLayout={onStageLayout}
          onIndexChange={setIndex}
          onPhotoLoadError={onPhotoLoadError}
          onDragCloseStart={() => setIsDraggedAway(true)}
          onClose={onClose}
          areKeysPaused={isMenuVisible || !!photoPendingRemoval}
          header={
            <View style={[viewerStyles.bar, {marginTop: insets.top}]}>
              <PressableWithFeedback
                accessibilityLabel={translate('common.close')}
                accessibilityRole={CONST.ROLE.BUTTON}
                onPress={onClose}
                style={viewerStyles.button}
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
                    viewerStyles.count,
                    {color: theme.white},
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
                    style={viewerStyles.button}
                    testID="session-photo-viewer-more">
                    <Icon
                      src={KirokuIcons.ThreeDots}
                      width={MORE_ICON_SIZE}
                      height={MORE_ICON_SIZE}
                      fill={theme.white}
                    />
                  </PressableWithFeedback>
                ) : (
                  <View style={viewerStyles.button} />
                )}
              </View>
            </View>
          }
          footer={
            <View
              style={[
                viewerStyles.numbers,
                {paddingBottom: insets.bottom + NUMBER_BOTTOM_GAP},
              ]}>
              <SessionNumberBlock
                numbers={numbers}
                isOnPhoto
                scaleStyle={viewerStyles.scale}
              />
            </View>
          }
        />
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
      </GestureHandlerRootView>
    </Modal>
  );
}

SessionPhotoViewer.displayName = 'SessionPhotoViewer';

export default SessionPhotoViewer;
export type {
  SessionPhotoViewerPhoto,
  SessionPhotoViewerPlaceholder,
  SessionPhotoViewerProps,
} from './types';
