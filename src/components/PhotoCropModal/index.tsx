import {useImage} from 'expo-image';
import React, {useState} from 'react';
import {View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import {useSharedValue} from 'react-native-reanimated';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PhotoModal from '@components/PhotoModal';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import type {PhotoCrop} from '@libs/PhotoPicker/types';
import CONST from '@src/CONST';
import {getCircleSize, getCoverSize, getPhotoCrop} from './cropGeometry';
import PhotoCropStage from './PhotoCropStage';

const CLOSE_ICON_SIZE = 18;

/**
 * The longest side the photo is read at, in pixels. Zoomed all the way in, it
 * still looks about as sharp as the photo that's uploaded, at a fraction of the
 * memory the original can take.
 */
const MAX_IMAGE_SIDE = 2560;

type PhotoCropModalProps = {
  /** Where the photo is on this device. */
  uri: string;

  /** Called with the part of the photo that's in the circle. */
  onSave: (crop: PhotoCrop) => void;

  onCancel: () => void;

  /** Called when the photo can't be read. Whoever opened the screen closes it. */
  onError: (error: Error) => void;
};

/**
 * Where a profile photo is moved and zoomed under a circle, the shape it has
 * everywhere in the app. It's the app's own because iOS can only crop to a
 * square and a browser can't crop at all, so all three platforms crop alike.
 */
function PhotoCropModal({uri, onSave, onCancel, onError}: PhotoCropModalProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  const {windowWidth, windowHeight} = useWindowDimensions();
  // Until the stage has measured itself, it assumes the whole window.
  const [stageSize, setStageSize] = useState({
    width: windowWidth,
    height: windowHeight,
  });
  const image = useImage(uri, {
    maxWidth: MAX_IMAGE_SIDE,
    maxHeight: MAX_IMAGE_SIDE,
    onError,
  });

  const scale = useSharedValue(1);
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);

  const circleSize = getCircleSize(stageSize);
  const cover = getCoverSize(image ?? {width: 1, height: 1}, circleSize);

  const onStageLayout = ({nativeEvent}: LayoutChangeEvent) => {
    const {width, height} = nativeEvent.layout;
    setStageSize(previous =>
      previous.width === width && previous.height === height
        ? previous
        : {width, height},
    );
  };

  const save = () =>
    onSave(
      getPhotoCrop(
        {scale: scale.get(), offsetX: offsetX.get(), offsetY: offsetY.get()},
        cover,
        circleSize,
      ),
    );

  return (
    <PhotoModal onClose={onCancel} testID="photo-crop">
      <View style={styles.photoCrop}>
        <View
          style={[
            styles.photoModalBar,
            styles.justifyContentBetween,
            StyleUtils.getMarginTop(insets.top),
          ]}>
          <PressableWithFeedback
            accessibilityLabel={translate('common.cancel')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={onCancel}
            style={styles.iconTouchTarget}
            testID="photo-crop-cancel">
            <Icon
              src={KirokuIcons.Close}
              width={CLOSE_ICON_SIZE}
              height={CLOSE_ICON_SIZE}
              fill={theme.white}
            />
          </PressableWithFeedback>
          <Text style={[styles.headerText, styles.textOnPhoto]}>
            {translate('imageUpload.moveAndZoom')}
          </Text>
          {/* As wide as the button, so the title is in the middle. */}
          <View style={styles.iconTouchTarget} />
        </View>
        <PhotoCropStage
          image={image}
          cover={cover}
          circleSize={circleSize}
          position={{scale, offsetX, offsetY}}
          stageSize={stageSize}
          onStageLayout={onStageLayout}
          accessibilityLabel={translate('imageUpload.moveAndZoom')}
        />
        <View
          style={[
            styles.photoCropFooter,
            StyleUtils.getMarginBottom(insets.bottom),
          ]}>
          <Button
            success
            large
            text={translate('common.save')}
            onPress={save}
            isDisabled={!image}
            testID="photo-crop-save"
          />
        </View>
      </View>
    </PhotoModal>
  );
}

PhotoCropModal.displayName = 'PhotoCropModal';

export default PhotoCropModal;
