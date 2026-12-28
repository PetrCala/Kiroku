import React, {useState} from 'react';
import type {ReactNode} from 'react';
import type {LayoutChangeEvent} from 'react-native';
import PhotoModal from '@components/PhotoModal';
import SessionPhotoViewerStage from '@components/SessionPhotoViewer/SessionPhotoViewerStage';
import type {SessionPhotoViewerStageProps} from '@components/SessionPhotoViewer/SessionPhotoViewerStage';
import useWindowDimensions from '@hooks/useWindowDimensions';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

type PhotoViewerModalProps = Omit<
  SessionPhotoViewerStageProps,
  'stageSize' | 'onStageLayout' | 'onDragCloseStart'
> & {
  testID: string;

  /**
   * Menus and confirmations of the viewer's own. They go inside its modal,
   * because a phone shows one modal on top of another only when the second is
   * presented from the first.
   */
  children?: ReactNode;
};

/**
 * The full-screen modal photos are looked at in: black in both themes, with
 * every gesture `SessionPhotoViewerStage` brings. What lies over the photo is
 * the caller's: `SessionPhotoViewer` for a session, `ProfilePhotoViewer` for a
 * person.
 */
function PhotoViewerModal({
  testID,
  children,
  onClose,
  ...stageProps
}: PhotoViewerModalProps) {
  const {windowWidth, windowHeight} = useWindowDimensions();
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

  const onStageLayout = ({nativeEvent}: LayoutChangeEvent) => {
    const {width, height} = nativeEvent.layout;
    setStageSize(previous =>
      previous.width === width && previous.height === height
        ? previous
        : {width, height},
    );
  };

  return (
    <PhotoModal
      onClose={onClose}
      animationType={shouldSkipCloseFade ? 'none' : 'fade'}
      testID={testID}>
      <SessionPhotoViewerStage
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...stageProps}
        stageSize={stageSize}
        onStageLayout={onStageLayout}
        onDragCloseStart={() => setIsDraggedAway(true)}
        onClose={onClose}
      />
      {children}
    </PhotoModal>
  );
}

PhotoViewerModal.displayName = 'PhotoViewerModal';

export default PhotoViewerModal;
