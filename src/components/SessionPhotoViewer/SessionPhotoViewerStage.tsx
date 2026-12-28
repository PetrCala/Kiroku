import {Image} from 'expo-image';
import React, {useEffect, useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {ActivityIndicator, StyleSheet, View} from 'react-native';
import Text from '@components/Text';
import type {AccessibilityActionEvent, LayoutChangeEvent} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import getReleaseVelocity from '@libs/getReleaseVelocity';
import CONST from '@src/CONST';
import type {SessionPhotoViewerPhoto} from './types';
import {
  clamp,
  clampOffset,
  DOUBLE_TAP_SCALE,
  getCloseDuration,
  getFittedSize,
  getPageDrag,
  getPanMode,
  getPinchOffset,
  getSettledIndex,
  MAX_SCALE,
  MIN_PINCH_SCALE,
  PAN_MODE,
  shouldDismiss,
  ZOOMED_SCALE,
} from './viewerGeometry';
import type {PanMode, Size} from './viewerGeometry';

/** How long a page turn, a zoom or a snap back takes. */
const SETTLE_MS = 220;

/** A one-finger drag counts once it has moved this far. */
const PAN_START_DISTANCE = 10;

/** The longest gap between the two taps of a double tap. */
const DOUBLE_TAP_MS = 250;

/** While it's pulled down, the photo shrinks by up to this much... */
const DISMISS_SHRINK = 0.15;

/** ...and the black behind it fades to this, over this distance. */
const DISMISS_MIN_BACKGROUND = 0.2;
const DISMISS_FADE_DISTANCE = 400;

/** The bar and the number are gone once the photo is this far down. */
const CHROME_FADE_DISTANCE = 120;

type ZoomState = {
  scale: SharedValue<number>;
  offsetX: SharedValue<number>;
  offsetY: SharedValue<number>;
  dismissY: SharedValue<number>;
};

type ViewerPageProps = {
  photo: SessionPhotoViewerPhoto;
  stageSize: Size;

  /** Whether this is the photo on screen, the only one that zooms. */
  isCurrent: boolean;

  /** Whether its image is loaded: the one on screen and its neighbours. */
  isNear: boolean;

  zoom: ZoomState;
  onLoadError?: () => void;
  loadErrorText: string;
  isRound: boolean;
};

/** One photo of the strip, fitted whole into the stage. */
function ViewerPage({
  photo,
  stageSize,
  isCurrent,
  isNear,
  zoom,
  onLoadError,
  loadErrorText,
  isRound,
}: ViewerPageProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const [isLoaded, setIsLoaded] = useState(false);
  // The url that couldn't be loaded. A fresh one, once the caller has fetched
  // it, gets its own try.
  const [failedUrl, setFailedUrl] = useState<string>();
  const hasFailed = !!photo.url && failedUrl === photo.url;
  const fitted = getFittedSize({width: photo.w, height: photo.h}, stageSize);
  const {scale, offsetX, offsetY, dismissY} = zoom;

  const photoStyle = useAnimatedStyle(() => {
    if (!isCurrent) {
      return {transform: [{translateX: 0}, {translateY: 0}, {scale: 1}]};
    }
    const dismiss = dismissY.get();
    const shrink =
      1 - Math.min(dismiss / DISMISS_FADE_DISTANCE, 1) * DISMISS_SHRINK;
    return {
      transform: [
        {translateX: offsetX.get()},
        {translateY: offsetY.get() + dismiss},
        {scale: scale.get() * shrink},
      ],
    };
  }, [isCurrent]);

  return (
    <View
      // The stage takes every touch. A photo that took them would start the
      // browser's own image drag, which cancels the gesture.
      style={[
        styles.justifyContentCenter,
        styles.alignItemsCenter,
        styles.pointerEventsNone,
        StyleUtils.getWidthAndHeightStyle(stageSize.width, stageSize.height),
      ]}>
      {isNear ? (
        <Animated.View
          style={[
            StyleUtils.getWidthAndHeightStyle(fitted.width, fitted.height),
            isRound && [
              StyleUtils.getCircleStyle(fitted.width),
              styles.overflowHidden,
            ],
            photoStyle,
          ]}>
          {!isLoaded && (
            <View style={styles.sessionPhotoViewerLoading}>
              {hasFailed ? (
                <Text
                  style={[styles.textOnPhoto, styles.textAlignCenter]}
                  testID="session-photo-viewer-failed">
                  {loadErrorText}
                </Text>
              ) : (
                <ActivityIndicator size="small" color={theme.white} />
              )}
            </View>
          )}
          {!!photo.placeholder && (
            <Image
              // A smaller file of the same photo, drawn into the same box
              // under it. The photo covers it once it has loaded, and it's
              // never taken away, so nothing flashes or moves in between.
              source={{
                uri: photo.placeholder.url,
                cacheKey: photo.placeholder.path,
              }}
              cachePolicy="memory-disk"
              contentFit="contain"
              style={StyleSheet.absoluteFill}
              accessibilityIgnoresInvertColors
              testID="session-photo-viewer-placeholder"
            />
          )}
          {!!photo.url && (
            <Image
              // The path outlives the url, so a photo seen once still shows
              // after its url expired, and with no connection.
              source={{uri: photo.url, cacheKey: photo.path}}
              cachePolicy="memory-disk"
              contentFit="contain"
              style={StyleSheet.absoluteFill}
              onLoad={() => setIsLoaded(true)}
              onError={() => {
                setFailedUrl(photo.url);
                onLoadError?.();
              }}
              accessibilityIgnoresInvertColors
            />
          )}
        </Animated.View>
      ) : null}
    </View>
  );
}

type SessionPhotoViewerStageProps = {
  photos: SessionPhotoViewerPhoto[];

  /** The photo on screen */
  index: number;

  /** The size of the area between the bar and the number */
  stageSize: Size;
  onStageLayout: (event: LayoutChangeEvent) => void;

  /** Called once a swipe has settled on another photo */
  onIndexChange: (index: number) => void;
  onPhotoLoadError?: (photoId: string) => void;

  /**
   * Called when a drag down is let go of to close, as the photo starts to fly
   * off. `onClose` follows once it's gone.
   */
  onDragCloseStart: () => void;
  onClose: () => void;

  /** Whether the arrow keys are left alone, while a menu is over the photo */
  areKeysPaused?: boolean;

  /** The bar above the photo, which fades while the photo is pulled down */
  header: ReactNode;

  /** What lies under the photo, if anything, which fades with the bar */
  footer?: ReactNode;

  /**
   * What a screen reader calls the photo. Defaults to its place among the
   * others, "Photo 2 of 3".
   */
  accessibilityLabel?: string;

  /** What to say when a photo can't be loaded. Defaults to the session's. */
  loadErrorText?: string;

  /** Whether the photos, which are then square, are shown as circles. */
  isRound?: boolean;
};

/**
 * The viewer's photos and everything they do under a finger. One gesture
 * detector over the photo decides what a drag is when it starts: a zoomed photo
 * moves, a sideways drag turns the page, and a drag down pulls the photo away
 * to close. Two fingers pinch, a double tap zooms in or back out.
 *
 * It's all one gesture system rather than a scroll view with gestures inside,
 * so the swipe, the zoom and the drag can't fight over a touch, and a mouse
 * drag on the web does what a finger does on a phone.
 */
function SessionPhotoViewerStage({
  photos,
  index,
  stageSize,
  onStageLayout,
  onIndexChange,
  onPhotoLoadError,
  onDragCloseStart,
  onClose,
  areKeysPaused = false,
  header,
  footer,
  accessibilityLabel,
  loadErrorText,
  isRound = false,
}: SessionPhotoViewerStageProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const photoCount = photos.length;
  const currentPhoto = photos.at(index);

  // The strip of photos, moved so the current one fills the stage.
  const pageX = useSharedValue(-index * stageSize.width);
  const currentIndex = useSharedValue(index);
  const pageCount = useSharedValue(photoCount);
  const stageWidth = useSharedValue(stageSize.width);
  const stageHeight = useSharedValue(stageSize.height);
  // The current photo's size when fitted, which bounds how far it can move.
  const fittedWidth = useSharedValue(stageSize.width);
  const fittedHeight = useSharedValue(stageSize.height);

  const scale = useSharedValue(1);
  const offsetX = useSharedValue(0);
  const offsetY = useSharedValue(0);
  const dismissY = useSharedValue(0);
  // The whole viewer fades out as the photo flies off, so nothing is left on
  // screen when it closes.
  const viewerOpacity = useSharedValue(1);
  // Set once a drag down was let go of to close. Every gesture stops then, so
  // nothing can catch the photo on its way out.
  const isClosing = useSharedValue(false);

  // Where the gesture in progress started from.
  const startScale = useSharedValue(1);
  const startOffsetX = useSharedValue(0);
  const startOffsetY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);
  const panMode = useSharedValue<PanMode>(PAN_MODE.NONE);
  const isPinching = useSharedValue(false);
  // Whether the drag in progress has been given its job yet.
  const isPanDecided = useSharedValue(false);

  // The photo on screen, the stage's size or the photos changed: line the strip
  // up again and start the new photo unzoomed.
  useEffect(() => {
    const fitted = getFittedSize(
      {width: currentPhoto?.w, height: currentPhoto?.h},
      stageSize,
    );
    currentIndex.set(index);
    pageCount.set(photoCount);
    stageWidth.set(stageSize.width);
    stageHeight.set(stageSize.height);
    fittedWidth.set(fitted.width);
    fittedHeight.set(fitted.height);
    pageX.set(-index * stageSize.width);
    scale.set(1);
    offsetX.set(0);
    offsetY.set(0);
  }, [
    index,
    photoCount,
    stageSize,
    currentPhoto?.w,
    currentPhoto?.h,
    currentIndex,
    pageCount,
    stageWidth,
    stageHeight,
    fittedWidth,
    fittedHeight,
    pageX,
    scale,
    offsetX,
    offsetY,
  ]);

  /** Slide to the photo this many places away from the one being shown. */
  const goBy = (step: number) => {
    // From where the strip is headed, so two quick presses go two photos on.
    const target = Math.min(
      Math.max(currentIndex.get() + step, 0),
      photoCount - 1,
    );
    if (target === currentIndex.get()) {
      return;
    }
    // The index follows once the strip has arrived, as after a swipe, so
    // lining the strip up again doesn't cut the slide short.
    currentIndex.set(target);
    pageX.set(
      withTiming(
        -target * stageSize.width,
        {duration: SETTLE_MS},
        isFinished => {
          'worklet';

          if (isFinished) {
            scheduleOnRN(onIndexChange, target);
          }
        },
      ),
    );
  };

  // A browser has arrow keys for what a finger does by swiping.
  useEffect(() => {
    if (
      getPlatform() !== CONST.PLATFORM.WEB ||
      photoCount < 2 ||
      areKeysPaused
    ) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        goBy(1);
      } else if (event.key === 'ArrowLeft') {
        goBy(-1);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const gesture = useMemo(() => {
    /** Back inside the stage, or fully out when pinched past it. */
    const settleZoom = () => {
      'worklet';

      const settledScale = clamp(scale.get(), 1, MAX_SCALE);
      scale.set(withTiming(settledScale, {duration: SETTLE_MS}));
      offsetX.set(
        withTiming(
          clampOffset(
            offsetX.get(),
            fittedWidth.get(),
            stageWidth.get(),
            settledScale,
          ),
          {duration: SETTLE_MS},
        ),
      );
      offsetY.set(
        withTiming(
          clampOffset(
            offsetY.get(),
            fittedHeight.get(),
            stageHeight.get(),
            settledScale,
          ),
          {duration: SETTLE_MS},
        ),
      );
    };

    const pinch = Gesture.Pinch()
      .onStart(event => {
        'worklet';

        if (isClosing.get()) {
          return;
        }

        // A second finger takes over from a one-finger drag. What the drag had
        // started goes back, so lifting the fingers can't turn the page or
        // close the viewer.
        const mode = panMode.get();
        if (mode === PAN_MODE.PAGE) {
          pageX.set(
            withTiming(-currentIndex.get() * stageWidth.get(), {
              duration: SETTLE_MS,
            }),
          );
        } else if (mode === PAN_MODE.DISMISS) {
          dismissY.set(withTiming(0, {duration: SETTLE_MS}));
        }
        panMode.set(PAN_MODE.NONE);
        isPanDecided.set(true);
        isPinching.set(true);
        startScale.set(scale.get());
        startOffsetX.set(offsetX.get());
        startOffsetY.set(offsetY.get());
        startFocalX.set(event.focalX - stageWidth.get() / 2);
        startFocalY.set(event.focalY - stageHeight.get() / 2);
      })
      .onUpdate(event => {
        'worklet';

        if (isClosing.get()) {
          return;
        }
        const nextScale = clamp(
          startScale.get() * event.scale,
          MIN_PINCH_SCALE,
          MAX_SCALE,
        );
        offsetX.set(
          getPinchOffset(
            startFocalX.get(),
            event.focalX - stageWidth.get() / 2,
            startOffsetX.get(),
            startScale.get(),
            nextScale,
          ),
        );
        offsetY.set(
          getPinchOffset(
            startFocalY.get(),
            event.focalY - stageHeight.get() / 2,
            startOffsetY.get(),
            startScale.get(),
            nextScale,
          ),
        );
        scale.set(nextScale);
      })
      .onEnd(() => {
        'worklet';

        if (isClosing.get()) {
          return;
        }
        settleZoom();
      })
      .onFinalize(() => {
        'worklet';

        isPinching.set(false);
      });

    const pan = Gesture.Pan()
      .minDistance(PAN_START_DISTANCE)
      .withTestId('session-photo-viewer-pan')
      .onStart(event => {
        'worklet';

        if (isClosing.get() || isPinching.get()) {
          panMode.set(PAN_MODE.NONE);
          isPanDecided.set(true);
          return;
        }
        startOffsetX.set(offsetX.get());
        startOffsetY.set(offsetY.get());
        // A browser reports no movement yet when the drag starts. The first
        // move then decides what the drag does.
        const hasMoved = event.translationX !== 0 || event.translationY !== 0;
        isPanDecided.set(hasMoved);
        panMode.set(
          hasMoved
            ? getPanMode(
                event.translationX,
                event.translationY,
                scale.get(),
                pageCount.get(),
              )
            : PAN_MODE.NONE,
        );
      })
      .onUpdate(event => {
        'worklet';

        if (isClosing.get() || isPinching.get()) {
          return;
        }
        if (
          !isPanDecided.get() &&
          (event.translationX !== 0 || event.translationY !== 0)
        ) {
          isPanDecided.set(true);
          panMode.set(
            getPanMode(
              event.translationX,
              event.translationY,
              scale.get(),
              pageCount.get(),
            ),
          );
        }
        const mode = panMode.get();
        if (mode === PAN_MODE.PAGE) {
          pageX.set(
            -currentIndex.get() * stageWidth.get() +
              getPageDrag(
                event.translationX,
                currentIndex.get(),
                pageCount.get(),
              ),
          );
        } else if (mode === PAN_MODE.DISMISS) {
          dismissY.set(Math.max(0, event.translationY));
        } else if (mode === PAN_MODE.MOVE) {
          offsetX.set(startOffsetX.get() + event.translationX);
          offsetY.set(startOffsetY.get() + event.translationY);
        }
      })
      .onEnd(event => {
        'worklet';

        if (isClosing.get()) {
          return;
        }
        const mode = panMode.get();
        panMode.set(PAN_MODE.NONE);
        if (mode === PAN_MODE.PAGE) {
          const nextIndex = getSettledIndex(
            currentIndex.get(),
            pageCount.get(),
            event.translationX,
            getReleaseVelocity(event.velocityX),
            stageWidth.get(),
          );
          currentIndex.set(nextIndex);
          pageX.set(
            withTiming(
              -nextIndex * stageWidth.get(),
              {duration: SETTLE_MS},
              isFinished => {
                'worklet';

                if (isFinished) {
                  scheduleOnRN(onIndexChange, nextIndex);
                }
              },
            ),
          );
        } else if (mode === PAN_MODE.DISMISS) {
          const velocityY = getReleaseVelocity(event.velocityY);
          if (shouldDismiss(dismissY.get(), velocityY)) {
            isClosing.set(true);
            scheduleOnRN(onDragCloseStart);
            // On at the speed it was thrown, fading as it goes.
            const closeTiming = {
              duration: getCloseDuration(
                stageHeight.get() - dismissY.get(),
                velocityY,
              ),
              easing: Easing.linear,
            };
            viewerOpacity.set(withTiming(0, closeTiming));
            dismissY.set(
              withTiming(stageHeight.get(), closeTiming, isFinished => {
                'worklet';

                if (isFinished) {
                  scheduleOnRN(onClose);
                }
              }),
            );
          } else {
            dismissY.set(withTiming(0, {duration: SETTLE_MS}));
          }
        } else if (mode === PAN_MODE.MOVE) {
          settleZoom();
        }
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(DOUBLE_TAP_MS)
      .onEnd((event, didSucceed) => {
        'worklet';

        if (!didSucceed || isClosing.get()) {
          return;
        }
        if (scale.get() > ZOOMED_SCALE) {
          scale.set(withTiming(1, {duration: SETTLE_MS}));
          offsetX.set(withTiming(0, {duration: SETTLE_MS}));
          offsetY.set(withTiming(0, {duration: SETTLE_MS}));
          return;
        }
        // Zoom into the point that was tapped, as far as the edges allow.
        const tapX = event.x - stageWidth.get() / 2;
        const tapY = event.y - stageHeight.get() / 2;
        scale.set(withTiming(DOUBLE_TAP_SCALE, {duration: SETTLE_MS}));
        offsetX.set(
          withTiming(
            clampOffset(
              getPinchOffset(tapX, tapX, 0, 1, DOUBLE_TAP_SCALE),
              fittedWidth.get(),
              stageWidth.get(),
              DOUBLE_TAP_SCALE,
            ),
            {duration: SETTLE_MS},
          ),
        );
        offsetY.set(
          withTiming(
            clampOffset(
              getPinchOffset(tapY, tapY, 0, 1, DOUBLE_TAP_SCALE),
              fittedHeight.get(),
              stageHeight.get(),
              DOUBLE_TAP_SCALE,
            ),
            {duration: SETTLE_MS},
          ),
        );
      });

    return Gesture.Simultaneous(pinch, pan, doubleTap);
  }, [
    currentIndex,
    dismissY,
    fittedHeight,
    fittedWidth,
    isClosing,
    isPanDecided,
    isPinching,
    offsetX,
    offsetY,
    onClose,
    onDragCloseStart,
    onIndexChange,
    pageCount,
    pageX,
    panMode,
    scale,
    stageHeight,
    stageWidth,
    startFocalX,
    startFocalY,
    startOffsetX,
    startOffsetY,
    startScale,
    viewerOpacity,
  ]);

  const stripStyle = useAnimatedStyle(() => ({
    transform: [{translateX: pageX.get()}],
  }));
  const backgroundStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      dismissY.get(),
      [0, DISMISS_FADE_DISTANCE],
      [1, DISMISS_MIN_BACKGROUND],
      Extrapolation.CLAMP,
    ),
  }));
  const viewerStyle = useAnimatedStyle(() => ({
    opacity: viewerOpacity.get(),
  }));
  const chromeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      dismissY.get(),
      [0, CHROME_FADE_DISTANCE],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  const onAccessibilityAction = ({nativeEvent}: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'increment') {
      goBy(1);
    } else if (nativeEvent.actionName === 'decrement') {
      goBy(-1);
    }
  };

  const zoom: ZoomState = {scale, offsetX, offsetY, dismissY};

  return (
    <Animated.View style={[styles.flex1, styles.overflowHidden, viewerStyle]}>
      <Animated.View
        style={[styles.sessionPhotoViewerBackground, backgroundStyle]}
      />
      {/* The header and the footer lie above the photo, which may be zoomed or
          pulled over them. */}
      <Animated.View
        style={[styles.zIndex1, chromeStyle]}
        pointerEvents="box-none">
        {header}
      </Animated.View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.flex1}
          onLayout={onStageLayout}
          accessible
          // A screen reader can't swipe the photos, so it adjusts them instead.
          accessibilityRole={photoCount > 1 ? 'adjustable' : 'image'}
          accessibilityLabel={
            accessibilityLabel ??
            translate('sessionPhotos.photo', {
              index: index + 1,
              count: photoCount,
            })
          }
          accessibilityActions={
            photoCount > 1
              ? [{name: 'increment'}, {name: 'decrement'}]
              : undefined
          }
          onAccessibilityAction={onAccessibilityAction}
          testID="session-photo-viewer-stage">
          <Animated.View
            style={[
              styles.flexRow,
              styles.h100,
              StyleUtils.getWidthStyle(photoCount * stageSize.width),
              stripStyle,
            ]}>
            {photos.map((photo, photoIndex) => (
              <ViewerPage
                key={photo.id}
                photo={photo}
                stageSize={stageSize}
                isCurrent={photoIndex === index}
                isNear={Math.abs(photoIndex - index) <= 1}
                zoom={zoom}
                loadErrorText={
                  loadErrorText ?? translate('sessionPhotos.error.load')
                }
                isRound={isRound}
                onLoadError={
                  onPhotoLoadError
                    ? () => onPhotoLoadError(photo.id)
                    : undefined
                }
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
      <Animated.View
        style={[styles.zIndex1, chromeStyle]}
        pointerEvents="box-none">
        {footer}
      </Animated.View>
    </Animated.View>
  );
}

SessionPhotoViewerStage.displayName = 'SessionPhotoViewerStage';

export default SessionPhotoViewerStage;
export type {SessionPhotoViewerStageProps};
