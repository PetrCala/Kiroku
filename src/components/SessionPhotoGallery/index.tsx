import React, {useMemo, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import ConfirmModal from '@components/ConfirmModal';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Image from '@components/Image';
import RESIZE_MODES from '@components/Image/resizeModes';
import PlusLimitGate from '@components/PlusLimitSheet/PlusLimitGate';
import usePlusLimitSheet from '@components/PlusLimitSheet/usePlusLimitSheet';
import PopoverMenu from '@components/PopoverMenu';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import {PressableWithFeedback} from '@components/Pressable';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import type {SessionPhotoViewerPhoto} from '@components/SessionPhotoViewer/types';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useSessionPhotoUploads from '@hooks/useSessionPhotoUploads';
import useSteadyPress from '@hooks/useSteadyPress';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionNumbers} from '@libs/SessionNumbers';
import * as SessionPhotoPicker from '@libs/SessionPhotoPicker';
import type {PickResult} from '@libs/SessionPhotoPicker/types';
import * as SessionPhotoActions from '@userActions/SessionPhoto';
import * as SessionPhotoUpload from '@userActions/SessionPhotoUpload';
import type {PendingSessionPhoto} from '@userActions/SessionPhotoUpload';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ROUTES from '@src/ROUTES';
import type {AnchorPosition} from '@src/styles';
import type {
  DrinkingSessionId,
  SessionPhotoId,
  SessionPhotos,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useSessionPhotoUrls from './useSessionPhotoUrls';

const ACTION_ICON_SIZE = 16;
const STATUS_ICON_SIZE = 24;

type SessionPhotoGalleryProps = {
  /** The session the photos hang off. */
  sessionId: DrinkingSessionId;

  /** The session's photo records, as stored on the session (RFC §4.2). */
  photos: SessionPhotos | undefined;

  /**
   * The session's owner. Omitted when it is the signed-in user's own session,
   * which is also the only case that can add or remove a photo.
   */
  ownerID?: UserID;

  /**
   * Whether the user's own photos can be added and removed. Not on a shared
   * session, which takes no photo changes yet: its photos only show. Defaults
   * to true.
   */
  canChangePhotos?: boolean;

  /**
   * The session's number and scale, worked out with the owner's preferences.
   * When given, a tap on a photo opens it in the viewer, which shows these over
   * it and holds the remove or report action. Without it, the tap removes or
   * reports the photo as it always has.
   */
  viewerNumbers?: SessionNumbers;
};

type UploadTileProps = {
  upload: PendingSessionPhoto;

  /** Whether a failed upload can be tried again now (not while offline). */
  canRetry: boolean;

  /** They want to try a failed upload again */
  onRetry: () => void;

  /** Drops a failed upload, unless the tiles have only just moved */
  onDiscard: (discard: () => void) => void;
};

/**
 * A photo on its way to the session: the picked photo itself, faded, with how
 * far its upload has got. A failed one says so and is tapped to try again, or
 * dropped with the corner button.
 */
function UploadTile({upload, canRetry, onRetry, onDiscard}: UploadTileProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const isFailed = upload.status === CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED;
  const percent = Math.round(upload.progress * 100);

  let accessibilityLabel = translate('sessionPhotos.waitingPhoto');
  if (isFailed) {
    accessibilityLabel = translate('sessionPhotos.retryUpload');
  } else if (upload.status === CONST.SESSION_PHOTO_UPLOAD.STATUS.UPLOADING) {
    accessibilityLabel = translate('sessionPhotos.uploadingPhoto', {percent});
  }

  return (
    <View
      style={[
        styles.sessionPhotoTile,
        styles.cardSoftBG,
        styles.overflowHidden,
        isFailed && styles.sessionPhotoTileFailed,
      ]}
      testID="session-photo-upload">
      <PressableWithFeedback
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={CONST.ROLE.BUTTON}
        disabled={!isFailed || !canRetry}
        onPress={onRetry}
        style={[styles.flex1]}>
        <Image
          source={{uri: upload.previewUri}}
          style={styles.sessionPhotoTileImage}
          resizeMode={RESIZE_MODES.cover}
        />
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
          {isFailed ? (
            <Icon
              src={KirokuIcons.RotateLeft}
              width={STATUS_ICON_SIZE}
              height={STATUS_ICON_SIZE}
              fill={theme.danger}
            />
          ) : (
            <ActivityIndicator size="small" color={theme.spinner} />
          )}
        </View>
        {isFailed ? null : (
          <View
            style={[styles.pAbsolute, styles.sessionPhotoUploadProgressTrack]}>
            <View
              style={[
                styles.sessionPhotoUploadProgressFill,
                StyleUtils.getWidthStyle(`${percent}%`),
              ]}
              testID="session-photo-upload-progress"
            />
          </View>
        )}
      </PressableWithFeedback>
      {isFailed ? (
        <PressableWithFeedback
          accessibilityLabel={translate('sessionPhotos.discardUpload')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() =>
            onDiscard(() =>
              SessionPhotoUpload.discardSessionPhotoUpload(upload.id),
            )
          }
          style={[
            styles.pAbsolute,
            styles.p1,
            styles.appBG,
            styles.sessionPhotoUploadDiscard,
          ]}
          testID="session-photo-upload-discard">
          <Icon
            src={KirokuIcons.Close}
            width={ACTION_ICON_SIZE}
            height={ACTION_ICON_SIZE}
            fill={theme.textSupporting}
          />
        </PressableWithFeedback>
      ) : null}
    </View>
  );
}

/**
 * The photos on a session (RFC §9): a row of tiles, plus an add action on the
 * user's own session.
 *
 * The records come from the session in Onyx, so they arrive with the rest of it
 * and update when the server pushes a change from another device. The urls to
 * actually display them are fetched separately and held in state, because a
 * session photo is a private object served through a short-lived signed url
 * (see `useSessionPhotoUrls`).
 *
 * Adding offers the camera and the library, where several photos can be
 * picked at once. Each one uploads as its own tile, with its own progress and,
 * when it fails, its own retry (see `SessionPhotoUpload`). Uploads go straight
 * to the bucket, so they need a connection; offline, the gallery says so
 * rather than offering an add that can only fail.
 *
 * How many photos fit is up to Kiroku Plus while that plan is on
 * (docs/premium.md, 3.1). Then the add action stays at the limit and says so.
 * What's there already always shows and can always be removed.
 *
 * The viewer's own photos can be removed; someone else's can be reported.
 * Blocking already hides a whole user, so reporting is the narrower tool.
 */
function SessionPhotoGallery({
  sessionId,
  photos,
  ownerID,
  canChangePhotos = true,
  viewerNumbers,
}: SessionPhotoGalleryProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const [photoPendingRemoval, setPhotoPendingRemoval] =
    useState<SessionPhotoId | null>(null);
  const [isAddMenuVisible, setIsAddMenuVisible] = useState(false);
  const [addMenuAnchor, setAddMenuAnchor] = useState<AnchorPosition>({
    horizontal: 0,
    vertical: 0,
  });
  // Photos picked past the limit in the last pick, which the gallery owns up to.
  const [skippedCount, setSkippedCount] = useState(0);
  const addTileRef = useRef<View>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  // The urls the viewer couldn't load. Each one leads to one fresh fetch, so a
  // broken photo can't fetch in a loop, and a fresh url that expires later
  // still gets its own.
  const failedUrls = useRef(new Set<string>());
  const isOwnSession = !ownerID;
  const opensViewer = !!viewerNumbers;
  // What a tap on a tile does without the viewer: remove one's own photo, or
  // report someone else's. A shared session's own photos take neither.
  const hasTileAction = !isOwnSession || canChangePhotos;
  const {
    photos: signedPhotos,
    isLoading,
    hasError,
    refresh,
  } = useSessionPhotoUrls(sessionId, photos, ownerID);
  const uploads = useSessionPhotoUploads(sessionId);

  // Oldest first, so the gallery reads in the order the night happened.
  const orderedPhotos = useMemo(
    () =>
      Object.entries(signedPhotos).sort(
        ([, a], [, b]) => a.added_at - b.added_at,
      ),
    [signedPhotos],
  );

  // A dropped upload is gone for good, and the next tile takes its place.
  const discardIfSteady = useSteadyPress(
    [
      ...orderedPhotos.map(([photoId]) => photoId),
      isLoading ? 'placeholder' : '',
      ...uploads.map(upload => upload.id),
    ].join(),
  );

  const viewerPhotos: SessionPhotoViewerPhoto[] = orderedPhotos.map(
    ([photoId, photo]) => ({
      id: photoId,
      path: photo.path,
      w: photo.w,
      h: photo.h,
      url: photo.url,
    }),
  );

  const onViewerPhotoLoadError = (photoId: SessionPhotoId) => {
    const url = signedPhotos[photoId]?.url;
    if (!url || failedUrls.current.has(url)) {
      return;
    }
    failedUrls.current.add(url);
    refresh();
  };

  const {
    limit = CONST.SESSION_PHOTO_LIMIT,
    isBlocked,
    ask,
    show,
    sheet,
  } = usePlusLimitSheet<'add' | 'retry'>('SESSION_PHOTOS');

  const photoCount = Object.keys(photos ?? {}).length;
  // A photo still uploading takes its place under the limit already.
  const takenCount = photoCount + uploads.length;
  // There can be more than fit: they had Plus, or the limit was higher once.
  const roomLeft = Math.max(0, limit - takenCount);
  const canAddPhoto =
    isOwnSession && canChangePhotos && (roomLeft > 0 || isBlocked(takenCount));
  const failedCount = uploads.filter(
    upload => upload.status === CONST.SESSION_PHOTO_UPLOAD.STATUS.FAILED,
  ).length;

  const placeholderTile = (
    <View
      style={[
        styles.alignItemsCenter,
        styles.justifyContentCenter,
        styles.sessionPhotoTile,
        styles.cardSoftBG,
      ]}>
      <ActivityIndicator size="small" color={theme.spinner} />
    </View>
  );

  const addPhotos = (pick: () => Promise<PickResult>) => {
    pick()
      .then(({photos: picked, skippedCount: skipped}) => {
        setSkippedCount(skipped);
        SessionPhotoUpload.addSessionPhotos(sessionId, picked);
      })
      .catch((error: unknown) =>
        ErrorUtils.raiseAppError(ERRORS.IMAGE_UPLOAD.CHOICE_FAILED, error),
      );
  };

  const chooseFromLibrary = () =>
    addPhotos(() => SessionPhotoPicker.pickFromLibrary(roomLeft));

  const openAdding = () => {
    setSkippedCount(0);
    // Without a camera to offer there is nothing to choose between.
    if (!SessionPhotoPicker.canTakePhoto()) {
      chooseFromLibrary();
      return;
    }
    // A phone shows the menu docked at the bottom, so it opens at once. A wide
    // screen hangs it under the tile, wherever the tile turns out to be.
    setIsAddMenuVisible(true);
    addTileRef.current?.measureInWindow((x, y, width, height) =>
      setAddMenuAnchor({horizontal: x, vertical: y + height}),
    );
  };

  /** What they were about to do. It goes on by itself once there's room. */
  const goOn = (what: 'add' | 'retry') => {
    if (what === 'add') {
      openAdding();
      return;
    }
    uploads
      .filter(({limitRefusal}) => !!limitRefusal)
      .forEach(({id}) => SessionPhotoUpload.retrySessionPhotoUpload(id));
  };

  // The server can count differently, and says so when the photo is there.
  const retryUpload = ({id, limitRefusal}: PendingSessionPhoto) => {
    if (limitRefusal && show('retry', limitRefusal.limit)) {
      return;
    }
    SessionPhotoUpload.retrySessionPhotoUpload(id);
  };

  const addActions = [
    () => addPhotos(SessionPhotoPicker.takePhoto),
    chooseFromLibrary,
  ];
  // On a phone each picker opens once the menu has closed (`onSelected` runs
  // on its hide), since iOS won't present one sheet while another is leaving.
  // A browser opens a file dialog only from the tap itself, so there the
  // picker opens on the press (`onAddMenuItemSelected`).
  const opensOnTap = SessionPhotoPicker.mustOpenOnTap();
  const addMenuItems: PopoverMenuItem[] = [
    {
      icon: KirokuIcons.Camera,
      text: translate('sessionPhotos.takePhoto'),
      onSelected: opensOnTap ? undefined : addActions[0],
    },
    {
      icon: KirokuIcons.AddImage,
      text: translate('sessionPhotos.chooseFromLibrary'),
      onSelected: opensOnTap ? undefined : addActions[1],
    },
  ];

  const onAddMenuItemSelected = (item: PopoverMenuItem, index: number) => {
    setIsAddMenuVisible(false);
    if (opensOnTap) {
      addActions[index]?.();
    }
  };

  const onConfirmRemoval = () => {
    if (photoPendingRemoval) {
      SessionPhotoActions.deleteSessionPhoto(sessionId, photoPendingRemoval);
    }
    setPhotoPendingRemoval(null);
  };

  // One line under the row at most, the one that matters most right now.
  let statusLine: {text: string; isError: boolean} | null = null;
  if (isOffline && (isOwnSession || hasError)) {
    statusLine = {text: translate('sessionPhotos.offline'), isError: false};
  } else if (hasError) {
    statusLine = {text: translate('sessionPhotos.error.load'), isError: true};
  } else if (isOwnSession && failedCount > 0) {
    statusLine = {
      text: translate('sessionPhotos.uploadFailed', {count: failedCount}),
      isError: true,
    };
  } else if (isOwnSession && skippedCount > 0) {
    statusLine = {
      text: translate('sessionPhotos.skipped', {limit}),
      isError: false,
    };
  } else if (isOwnSession && photoCount >= limit && !isBlocked(photoCount)) {
    statusLine = {
      text: translate('sessionPhotos.limitReached', {limit}),
      isError: false,
    };
  }

  return (
    <View>
      <View style={[styles.flexRow, styles.flexWrap, styles.gap2]}>
        {orderedPhotos.map(([photoId, photo], index) => (
          <PressableWithFeedback
            key={photoId}
            accessibilityLabel={translate('sessionPhotos.photo', {
              index: index + 1,
              count: orderedPhotos.length,
            })}
            accessibilityRole={CONST.ROLE.BUTTON}
            disabled={!opensViewer && !hasTileAction}
            onPress={() => {
              if (opensViewer) {
                setViewerIndex(index);
              } else if (isOwnSession) {
                setPhotoPendingRemoval(photoId);
              } else {
                Navigation.navigate(
                  ROUTES.PROFILE_REPORT_USER.getRoute(ownerID, photo.path),
                );
              }
            }}
            style={[
              styles.sessionPhotoTile,
              styles.cardSoftBG,
              styles.overflowHidden,
            ]}>
            <Image
              source={{uri: photo.url}}
              style={styles.sessionPhotoTileImage}
              resizeMode={RESIZE_MODES.cover}
            />
            {/* The action a tap performs, said once on the tile itself. A tap
                that opens the viewer needs no sign: the action is in there. */}
            {opensViewer || !hasTileAction ? null : (
              <View
                style={[
                  styles.pAbsolute,
                  styles.p1,
                  styles.appBG,
                  styles.sessionPhotoTileAction,
                ]}
                testID="session-photo-tile-action">
                <Icon
                  src={isOwnSession ? KirokuIcons.Delete : KirokuIcons.Info}
                  width={ACTION_ICON_SIZE}
                  height={ACTION_ICON_SIZE}
                  fill={theme.textSupporting}
                />
              </View>
            )}
          </PressableWithFeedback>
        ))}
        {/* A photo that just uploaded leaves its own tile when its record
            lands, and shows here until its url arrives. */}
        {isLoading ? placeholderTile : null}
        {uploads.map(upload => (
          <UploadTile
            key={upload.id}
            upload={upload}
            canRetry={!isOffline}
            onRetry={() => retryUpload(upload)}
            onDiscard={discardIfSteady}
          />
        ))}
        {canAddPhoto ? (
          <View ref={addTileRef}>
            <PressableWithFeedback
              accessibilityLabel={translate('sessionPhotos.addPhoto')}
              accessibilityRole={CONST.ROLE.BUTTON}
              disabled={isOffline}
              onPress={() => ask('add', takenCount, goOn)}
              style={[
                styles.alignItemsCenter,
                styles.justifyContentCenter,
                styles.border,
                styles.appBG,
                styles.sessionPhotoTile,
                isOffline && styles.buttonOpacityDisabled,
              ]}
              testID="session-add-photo">
              <Icon src={KirokuIcons.Plus} fill={theme.icon} />
            </PressableWithFeedback>
          </View>
        ) : null}
      </View>
      {statusLine ? (
        <Text
          style={[
            statusLine.isError
              ? styles.textLabelError
              : styles.textLabelSupporting,
            styles.mt2,
          ]}
          testID="session-photos-status">
          {statusLine.text}
        </Text>
      ) : null}
      <PopoverMenu
        isVisible={isAddMenuVisible}
        onClose={() => setIsAddMenuVisible(false)}
        onItemSelected={onAddMenuItemSelected}
        menuItems={addMenuItems}
        anchorPosition={addMenuAnchor}
        anchorAlignment={{
          horizontal: CONST.MODAL.ANCHOR_ORIGIN_HORIZONTAL.LEFT,
          vertical: CONST.MODAL.ANCHOR_ORIGIN_VERTICAL.TOP,
        }}
        anchorRef={addTileRef}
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
      <PlusLimitGate sheet={sheet} onGoOn={goOn} />
      {viewerNumbers && viewerIndex !== null ? (
        <SessionPhotoViewer
          photos={viewerPhotos}
          initialIndex={viewerIndex}
          sessionId={sessionId}
          ownerID={ownerID}
          canRemove={canChangePhotos}
          numbers={viewerNumbers}
          onPhotoLoadError={onViewerPhotoLoadError}
          onClose={() => setViewerIndex(null)}
        />
      ) : null}
    </View>
  );
}

SessionPhotoGallery.displayName = 'SessionPhotoGallery';
export default SessionPhotoGallery;
