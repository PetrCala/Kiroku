import {Image} from 'expo-image';
import type {ImageRef} from 'expo-image';
import React, {useEffect, useMemo, useRef} from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import Svg, {Circle, Path} from 'react-native-svg';
import {
  clamp,
  clampOffset,
  DOUBLE_TAP_SCALE,
  getPinchOffset,
  MAX_SCALE,
  MIN_PINCH_SCALE,
  ZOOMED_SCALE,
} from '@components/SessionPhotoViewer/viewerGeometry';
import type {Size} from '@components/SessionPhotoViewer/viewerGeometry';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import {getDraggedOffset, getMaskPath, getWheelZoom} from './cropGeometry';

/** How long a double tap's zoom, or the way back from past an edge, takes. */
const SETTLE_MS = 220;

/**
 * A drag counts once the finger has moved this far. Anything shorter can be a
 * tap that slipped, and a drag ending right after a double tap would stop its
 * zoom.
 */
const PAN_START_DISTANCE = 10;

/** The longest gap between the two taps of a double tap. */
const DOUBLE_TAP_MS = 250;

/** How dark the photo is outside the circle. */
const MASK_OPACITY = 0.6;

const CIRCLE_LINE_WIDTH = 1.5;

/** The photo's position under the circle, as the gestures move it. */
type CropPositionValues = {
  scale: SharedValue<number>;
  offsetX: SharedValue<number>;
  offsetY: SharedValue<number>;
};

type PhotoCropStageProps = {
  /** The photo, or `null` while it's being read. */
  image: ImageRef | null;

  /** The size the photo is drawn at before any zoom. */
  cover: Size;

  circleSize: number;
  position: CropPositionValues;
  stageSize: Size;
  onStageLayout: (event: LayoutChangeEvent) => void;
  accessibilityLabel: string;
};

/**
 * The photo under the circle it's cropped to. One finger moves it, two zoom
 * it, a double tap zooms in or back out, and in a browser so does the wheel. It
 * can be pulled past its edge while a finger is down and then slides back, so
 * the circle is never left partly empty.
 */
function PhotoCropStage({
  image,
  cover,
  circleSize,
  position,
  stageSize,
  onStageLayout,
  accessibilityLabel,
}: PhotoCropStageProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const stageRef = useRef<View>(null);
  const {scale, offsetX, offsetY} = position;

  // Where the pinch in progress started from.
  const startScale = useSharedValue(1);
  const startOffsetX = useSharedValue(0);
  const startOffsetY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);
  const isPinching = useSharedValue(false);

  // Another circle or another photo starts over, as the offsets are measured
  // in the old one's size.
  useEffect(() => {
    scale.set(1);
    offsetX.set(0);
    offsetY.set(0);
  }, [circleSize, cover.width, cover.height, scale, offsetX, offsetY]);

  const gesture = useMemo(() => {
    const settle = (nextScale: number, nextX: number, nextY: number) => {
      'worklet';

      const timing = {duration: SETTLE_MS};
      scale.set(withTiming(nextScale, timing));
      offsetX.set(
        withTiming(
          clampOffset(nextX, cover.width, circleSize, nextScale),
          timing,
        ),
      );
      offsetY.set(
        withTiming(
          clampOffset(nextY, cover.height, circleSize, nextScale),
          timing,
        ),
      );
    };

    /** Back over the circle, wherever the fingers left the photo. */
    const settleInside = () => {
      'worklet';

      settle(clamp(scale.get(), 1, MAX_SCALE), offsetX.get(), offsetY.get());
    };

    const pinch = Gesture.Pinch()
      .onStart(event => {
        'worklet';

        isPinching.set(true);
        startScale.set(scale.get());
        startOffsetX.set(offsetX.get());
        startOffsetY.set(offsetY.get());
        startFocalX.set(event.focalX - stageSize.width / 2);
        startFocalY.set(event.focalY - stageSize.height / 2);
      })
      .onUpdate(event => {
        'worklet';

        const nextScale = clamp(
          startScale.get() * event.scale,
          MIN_PINCH_SCALE,
          MAX_SCALE,
        );
        offsetX.set(
          getPinchOffset(
            startFocalX.get(),
            event.focalX - stageSize.width / 2,
            startOffsetX.get(),
            startScale.get(),
            nextScale,
          ),
        );
        offsetY.set(
          getPinchOffset(
            startFocalY.get(),
            event.focalY - stageSize.height / 2,
            startOffsetY.get(),
            startScale.get(),
            nextScale,
          ),
        );
        scale.set(nextScale);
      })
      .onEnd(() => {
        'worklet';

        settleInside();
      })
      .onFinalize(() => {
        'worklet';

        isPinching.set(false);
      });

    const pan = Gesture.Pan()
      .minDistance(PAN_START_DISTANCE)
      .withTestId('photo-crop-pan')
      // Moves the photo by each step rather than to a place, so a finger that
      // stays down after a pinch carries on from where the pinch left it.
      .onChange(event => {
        'worklet';

        if (isPinching.get()) {
          return;
        }
        offsetX.set(
          getDraggedOffset(
            offsetX.get(),
            event.changeX,
            cover.width,
            circleSize,
            scale.get(),
          ),
        );
        offsetY.set(
          getDraggedOffset(
            offsetY.get(),
            event.changeY,
            cover.height,
            circleSize,
            scale.get(),
          ),
        );
      })
      .onEnd(() => {
        'worklet';

        if (!isPinching.get()) {
          settleInside();
        }
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(DOUBLE_TAP_MS)
      .onEnd((event, didSucceed) => {
        'worklet';

        if (!didSucceed) {
          return;
        }
        // In on the point that was tapped, and back out from the circle's
        // centre, which keeps what's in the middle there.
        const isZoomed = scale.get() > ZOOMED_SCALE;
        const nextScale = isZoomed ? 1 : DOUBLE_TAP_SCALE;
        const x = isZoomed ? 0 : event.x - stageSize.width / 2;
        const y = isZoomed ? 0 : event.y - stageSize.height / 2;
        settle(
          nextScale,
          getPinchOffset(x, x, offsetX.get(), scale.get(), nextScale),
          getPinchOffset(y, y, offsetY.get(), scale.get(), nextScale),
        );
      });

    return Gesture.Simultaneous(pinch, pan, doubleTap);
  }, [
    circleSize,
    cover.height,
    cover.width,
    isPinching,
    offsetX,
    offsetY,
    scale,
    stageSize.height,
    stageSize.width,
    startFocalX,
    startFocalY,
    startOffsetX,
    startOffsetY,
    startScale,
  ]);

  // A mouse has no second finger, so the wheel zooms, on the spot under the
  // pointer. The listener is added by hand because React's own can't stop the
  // browser from zooming the page on a trackpad pinch.
  useEffect(() => {
    const stage = stageRef.current as unknown as HTMLElement | null;
    if (getPlatform() !== CONST.PLATFORM.WEB || !stage) {
      return undefined;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const {left, top} = stage.getBoundingClientRect();
      const x = event.clientX - left - stageSize.width / 2;
      const y = event.clientY - top - stageSize.height / 2;
      const from = scale.get();
      const to = clamp(from * getWheelZoom(event), 1, MAX_SCALE);
      offsetX.set(
        clampOffset(
          getPinchOffset(x, x, offsetX.get(), from, to),
          cover.width,
          circleSize,
          to,
        ),
      );
      offsetY.set(
        clampOffset(
          getPinchOffset(y, y, offsetY.get(), from, to),
          cover.height,
          circleSize,
          to,
        ),
      );
      scale.set(to);
    };
    stage.addEventListener('wheel', onWheel, {passive: false});
    return () => stage.removeEventListener('wheel', onWheel);
  }, [
    circleSize,
    cover.height,
    cover.width,
    offsetX,
    offsetY,
    scale,
    stageSize.height,
    stageSize.width,
  ]);

  const photoStyle = useAnimatedStyle(() => ({
    transform: [
      {translateX: offsetX.get()},
      {translateY: offsetY.get()},
      {scale: scale.get()},
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        ref={stageRef}
        style={styles.photoCropStage}
        onLayout={onStageLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        testID="photo-crop-stage">
        {/* The stage takes every touch. A photo that took them would start the
            browser's own image drag, which cancels the gesture. */}
        <Animated.View style={[styles.pointerEventsNone, photoStyle]}>
          {image ? (
            <Image
              source={image}
              // Read at a size that stays sharp when it's zoomed in, so it
              // isn't to be shrunk to the size it's laid out at.
              allowDownscaling={false}
              contentFit="fill"
              style={StyleUtils.getWidthAndHeightStyle(
                cover.width,
                cover.height,
              )}
              accessibilityIgnoresInvertColors
              testID="photo-crop-image"
            />
          ) : (
            <ActivityIndicator size="small" color={theme.white} />
          )}
        </Animated.View>
        <View style={[StyleSheet.absoluteFill, styles.pointerEventsNone]}>
          <Svg width={stageSize.width} height={stageSize.height}>
            <Path
              d={getMaskPath(stageSize, circleSize)}
              fill={theme.black}
              fillOpacity={MASK_OPACITY}
              fillRule="evenodd"
            />
            <Circle
              cx={stageSize.width / 2}
              cy={stageSize.height / 2}
              r={circleSize / 2}
              fill="none"
              stroke={theme.white}
              strokeWidth={CIRCLE_LINE_WIDTH}
            />
          </Svg>
        </View>
      </View>
    </GestureDetector>
  );
}

PhotoCropStage.displayName = 'PhotoCropStage';

export default PhotoCropStage;
