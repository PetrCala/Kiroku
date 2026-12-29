import {Image} from 'expo-image';
import React, {useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
// The type only: what the app's ScrollView hands out as its ref.
// eslint-disable-next-line no-restricted-imports
import type {ScrollView as RNScrollView} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import SessionPhotoDots from '@components/SessionFeed/SessionPhotoDots';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import SessionNumberBlock from '@components/SessionNumberBlock';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import getPressLocationY from '@libs/getPressLocationY';
import type {PressEvent} from '@libs/getPressLocationY/types';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {SessionReplayDrive, SessionReplayPhoto} from '@libs/SessionReplay';
import {getReplayPhotoZoom} from '@libs/SessionReplay/photos';
import CONST from '@src/CONST';
import SessionPagePhotoSteps from './SessionPagePhotoSteps';
import useSessionPagePhotoSteps from './useSessionPagePhotoSteps';

/** The photo is 400 high on a 375 wide screen, whatever its shape. */
const HEIGHT_PER_WIDTH = 400 / 375;

/** The round back button on a photo that runs up under the status bar. */
const BACK_SIZE = 44;
const BACK_ICON_SIZE = 20;
const BACK_TOP = 6;
const BACK_OPACITY = 0.6;

/**
 * The count, level with the back button's middle. Without the button it keeps
 * that distance from the photo's top.
 */
const COUNT_HEIGHT = 24;
const COUNT_OPACITY = 0.72;

const SHADE_STOPS = [
  {location: 0, opacity: 0},
  {location: 0.45, opacity: 0.62},
  {location: 1, opacity: 0.86},
];
const SCROLL_EVENT_THROTTLE = 16;

type FirstPhotoZoomProps = {
  replay?: SessionReplayDrive;
  children: ReactNode;
};

/**
 * The first photo's image, which settles in on a play where no photo steps
 * in (docs/session-replay.md, 9.3): it starts larger and comes to its size
 * over the play, drawn from the play's one clock. Only the image moves, not
 * the shade or the number on it. Without a play, and at rest, it's the image
 * as it always was. It's there with or without a play, so a play that starts
 * on a tap replaces no view.
 */
function FirstPhotoZoom({replay, children}: FirstPhotoZoomProps) {
  const styles = useThemeStyles();
  const time = replay?.time;
  const timeline = replay?.timeline;
  const zoomStyle = useAnimatedStyle(() => ({
    transform: [
      {
        scale: time && timeline ? getReplayPhotoZoom(time.get(), timeline) : 1,
      },
    ],
  }));
  return (
    <Animated.View style={[styles.sessionPagePhotoZoom, zoomStyle]}>
      {children}
    </Animated.View>
  );
}

type SessionPagePhotosProps = {
  /**
   * What the test ids of its parts begin with: the page's own word, so that
   * each page's tests find their own photo.
   */
  testID: string;

  /** The session's photos, oldest first, at least one */
  photos: FeedPhoto[];

  /** What lies on the photo */
  numbers: SessionNumbers;

  /** The width of the page, which the photo spans */
  width: number;

  /** A play of the session replay, for the number on the photo */
  replay?: SessionReplayDrive;

  /**
   * The photos on the night, while it can be played. The ones that step in
   * have their images up from then on, unseen, so that they've loaded when a
   * tap plays the night on a page that opened settled and has no `replay` yet.
   */
  nightPhotos?: SessionReplayPhoto[];

  /**
   * A tap on the number, when the night can be played again. A tap there then
   * doesn't open the photo. Left out, every tap on a photo opens it.
   */
  onNumberPress?: () => void;

  /** Opens the viewer at a photo */
  onOpenPhoto: (index: number) => void;

  onLoadError: (photo: FeedPhoto) => void;

  /**
   * Goes back, from a round button on the photo. For a page whose photo runs
   * up under the status bar and so has no header. Left out, the photo lies
   * under the page's own header: no button, and nothing kept clear of the
   * status bar.
   */
  onBackPress?: () => void;
};

/**
 * The top of a session page when the session has photos (docs/session-feed.md,
 * 8.7): the photo edge to edge with the count on it, and the session's number
 * and scale along its bottom. Several photos swipe in place, with dots over
 * the number as on the card; a tap opens the one on screen in the viewer.
 *
 * A friend's page runs it up under the status bar with a round back button on
 * it (`onBackPress`). Your own page keeps its header, and the photo starts
 * under that.
 *
 * The number lies over the photos and takes no touches, so that a swipe that
 * begins on it still turns the page. A tap is the photo's in any case, and the
 * photo tells by where it landed whether it was meant for the number.
 */
function SessionPagePhotos({
  testID,
  photos,
  numbers,
  width,
  replay,
  nightPhotos,
  onNumberPress,
  onOpenPhoto,
  onLoadError,
  onBackPress,
}: SessionPagePhotosProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  // The furthest one swiped to and the next: the rest load when somebody gets
  // near them.
  const [furthest, setFurthest] = useState(0);
  const pagerRef = useRef<RNScrollView>(null);
  // On a timed night the photos added on it step in during a play, over the
  // pager (docs/session-replay.md, 9.2).
  const photoSteps = useSessionPagePhotoSteps({
    replay,
    nightPhotos,
    photos,
    page,
    width,
    pagerRef,
  });
  const {steps, isCovered, shownIndex} = photoSteps;
  const firstPhoto = photos.at(0);
  // Loaded wherever they are in the pager, since one of them is where it's
  // sent. A page that opened settled has them too, for its first play.
  const stepIds = new Set(steps.map(({photo}) => photo.id));
  // A photo that was removed may have been the one on screen. While a play's
  // photos cover the pager, it's the one they show.
  const current = isCovered ? shownIndex : Math.min(page, photos.length - 1);
  const height = Math.round(width * HEIGHT_PER_WIDTH);
  const buttonTop = (onBackPress ? insets.top : 0) + BACK_TOP;
  // How much of the photo's bottom the number and the scale cover. 0 until
  // they're laid out, and until then no tap counts as theirs.
  const [numberHeight, setNumberHeight] = useState(0);

  const onPhotoPress = (index: number, event?: PressEvent) => {
    // Asked only while a tap on the number is offered. A touch says where it
    // landed in the view it landed on: the photo's pressable or the image
    // inside it. The image fills the pressable, so either way that is its
    // place in the photo. A press with no place opens the photo.
    const tapY =
      onNumberPress && numberHeight > 0 ? getPressLocationY(event) : undefined;
    if (onNumberPress && tapY !== undefined && tapY >= height - numberHeight) {
      onNumberPress();
      return;
    }
    // While a play's photos cover the pager, the photo that was tapped is the
    // one they show.
    onOpenPhoto(isCovered ? shownIndex : index);
  };

  return (
    <View
      style={[
        styles.skeletonBG,
        StyleUtils.getWidthAndHeightStyle(width, height),
      ]}
      testID={`${testID}-photos`}>
      <ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        scrollEnabled={photos.length > 1}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={SCROLL_EVENT_THROTTLE}
        onScrollBeginDrag={photoSteps.onDragBegin}
        onScroll={({nativeEvent}) => {
          if (width === 0) {
            return;
          }
          const next = Math.round(nativeEvent.contentOffset.x / width);
          setPage(Math.min(Math.max(next, 0), photos.length - 1));
          setFurthest(previous => Math.max(previous, next));
        }}
        style={StyleSheet.absoluteFill}>
        {photos.map((photo, index) => {
          const image =
            !!photo.signed &&
            (index <= furthest + 1 || stepIds.has(photo.id)) ? (
              <Image
                // The path outlives the url, so a photo seen once still shows
                // after its url expired, and with no connection.
                source={{uri: photo.signed.url, cacheKey: photo.photo.path}}
                contentFit="cover"
                cachePolicy="memory-disk"
                style={styles.flex1}
                onLoad={() => photoSteps.onPagerLoad(photo.id)}
                onError={() => onLoadError(photo)}
              />
            ) : null;
          return (
            <PressableWithoutFeedback
              key={photo.id}
              accessibilityLabel={translate('sessionPhotos.photo', {
                index: index + 1,
                count: photos.length,
              })}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={event => onPhotoPress(index, event)}
              onPressIn={photoSteps.onPressIn}
              onPressOut={photoSteps.onPressOut}
              style={[
                StyleUtils.getWidthAndHeightStyle(width, height),
                styles.overflowHidden,
              ]}
              testID={`${testID}-photo-${index}`}>
              {index === 0 ? (
                <FirstPhotoZoom replay={replay}>{image}</FirstPhotoZoom>
              ) : (
                image
              )}
            </PressableWithoutFeedback>
          );
        })}
      </ScrollView>
      {firstPhoto && steps.length > 0 ? (
        <SessionPagePhotoSteps
          replay={replay}
          firstPhoto={firstPhoto}
          steps={steps}
          joins={photoSteps.joins}
          isShown={isCovered}
          onLoad={photoSteps.onCoverLoad}
          testID={testID}
        />
      ) : null}
      <View
        style={[
          styles.pAbsolute,
          styles.pointerEventsNone,
          styles.sessionPagePhotosShade,
        ]}>
        {/* Behind the number, not around it: on iOS a gradient's own padding
            moves its children down twice, which put the number below the
            photo's edge. */}
        <LinearGradient
          colors={SHADE_STOPS.map(({opacity}) =>
            StyleUtils.getColorWithOpacity(theme.photoScrim, opacity),
          )}
          locations={SHADE_STOPS.map(({location}) => location)}
          style={StyleSheet.absoluteFill}
        />
        <SessionPhotoDots
          count={photos.length}
          current={current}
          testID={`${testID}-photo-dots`}
        />
        {/* The page's label says all of this, the blackout included. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onLayout={({nativeEvent}) =>
            setNumberHeight(nativeEvent.layout.height)
          }
          testID={`${testID}-photo-number`}>
          <SessionNumberBlock
            numbers={numbers}
            isOnPhoto
            rowStyle={styles.ph4}
            scaleStyle={styles.sessionPageScale}
            replay={replay}
          />
        </View>
      </View>
      {onBackPress ? (
        <PressableWithFeedback
          accessibilityLabel={translate('common.back')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={onBackPress}
          style={[
            styles.pAbsolute,
            styles.alignItemsCenter,
            styles.justifyContentCenter,
            styles.sessionPagePhotosBack,
            StyleUtils.getTop(buttonTop),
            StyleUtils.getCircleStyle(BACK_SIZE),
            StyleUtils.getBackgroundColorWithOpacityStyle(
              theme.photoScrim,
              BACK_OPACITY,
            ),
          ]}
          testID={`${testID}-back`}>
          <Icon
            src={KirokuIcons.BackArrow}
            width={BACK_ICON_SIZE}
            height={BACK_ICON_SIZE}
            fill={theme.white}
          />
        </PressableWithFeedback>
      ) : null}
      {photos.length > 1 ? (
        <PressableWithFeedback
          accessibilityLabel={translate('sessionPhotos.photo', {
            index: current + 1,
            count: photos.length,
          })}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => onOpenPhoto(current)}
          style={[
            styles.pAbsolute,
            styles.justifyContentCenter,
            styles.sessionPagePhotosCount,
            StyleUtils.getTop(buttonTop + (BACK_SIZE - COUNT_HEIGHT) / 2),
            StyleUtils.getHeight(COUNT_HEIGHT),
            StyleUtils.getBackgroundColorWithOpacityStyle(
              theme.photoScrim,
              COUNT_OPACITY,
            ),
          ]}
          testID={`${testID}-photo-count`}>
          <Text
            style={[styles.textLabel, styles.textStrong, styles.textOnPhoto]}>
            {`${current + 1}/${photos.length}`}
          </Text>
        </PressableWithFeedback>
      ) : null}
    </View>
  );
}

SessionPagePhotos.displayName = 'SessionPagePhotos';

export default SessionPagePhotos;
export type {SessionPagePhotosProps};
