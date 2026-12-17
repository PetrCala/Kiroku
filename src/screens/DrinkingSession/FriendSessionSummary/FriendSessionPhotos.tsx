import {Image} from 'expo-image';
import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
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
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

/** The photo is 400 high on a 375 wide screen, whatever its shape. */
const HEIGHT_PER_WIDTH = 400 / 375;

/** The round back button on the photo, under the status bar. */
const BACK_SIZE = 44;
const BACK_ICON_SIZE = 20;
const BACK_LEFT = 8;
const BACK_TOP = 6;
const BACK_OPACITY = 0.6;

/** The count, 16 from the right, level with the back button's middle. */
const COUNT_RIGHT = 16;
const COUNT_HEIGHT = 24;
const COUNT_PADDING = 10;
const COUNT_OPACITY = 0.72;

/** The shade reaches 72 above the number row, from the photo's bottom. */
const SHADE_ABOVE_ROW = 72;
const SHADE_STOPS = [
  {location: 0, opacity: 0},
  {location: 0.45, opacity: 0.62},
  {location: 1, opacity: 0.86},
];
const SCALE_GAP = 10;
const SCROLL_EVENT_THROTTLE = 16;

type FriendSessionPhotosProps = {
  /** The session's photos, oldest first, at least one */
  photos: FeedPhoto[];

  /** What lies on the photo */
  numbers: SessionNumbers;

  /** The width of the page, which the photo spans */
  width: number;

  /** Opens the viewer at a photo */
  onOpenPhoto: (index: number) => void;

  onLoadError: (photo: FeedPhoto) => void;
  onBackPress: () => void;
};

/**
 * The top of a friend's session page when it has photos (docs/session-feed.md,
 * 8.7): the photo edge to edge, up under the status bar, with a round back
 * button and the count on it, and the session's number and scale along its
 * bottom. Several photos swipe in place, with dots over the number as on the
 * card; a tap opens the one on screen in the viewer.
 */
function FriendSessionPhotos({
  photos,
  numbers,
  width,
  onOpenPhoto,
  onLoadError,
  onBackPress,
}: FriendSessionPhotosProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  // The furthest one swiped to and the next: the rest load when somebody gets
  // near them.
  const [furthest, setFurthest] = useState(0);
  // A photo that was removed may have been the one on screen.
  const current = Math.min(page, photos.length - 1);
  const height = Math.round(width * HEIGHT_PER_WIDTH);
  const buttonTop = insets.top + BACK_TOP;

  return (
    <View
      style={{width, height, backgroundColor: theme.skeletonBase}}
      testID="friend-session-photos">
      <ScrollView
        horizontal
        pagingEnabled
        scrollEnabled={photos.length > 1}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={SCROLL_EVENT_THROTTLE}
        onScroll={({nativeEvent}) => {
          if (width === 0) {
            return;
          }
          const next = Math.round(nativeEvent.contentOffset.x / width);
          setPage(Math.min(Math.max(next, 0), photos.length - 1));
          setFurthest(previous => Math.max(previous, next));
        }}
        style={StyleSheet.absoluteFill}>
        {photos.map((photo, index) => (
          <PressableWithoutFeedback
            key={photo.id}
            accessibilityLabel={translate('sessionPhotos.photo', {
              index: index + 1,
              count: photos.length,
            })}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => onOpenPhoto(index)}
            style={{width, height}}
            testID={`friend-session-photo-${index}`}>
            {!!photo.signed && index <= furthest + 1 && (
              <Image
                // The path outlives the url, so a photo seen once still shows
                // after its url expired, and with no connection.
                source={{uri: photo.signed.url, cacheKey: photo.photo.path}}
                contentFit="cover"
                cachePolicy="memory-disk"
                style={styles.flex1}
                onError={() => onLoadError(photo)}
              />
            )}
          </PressableWithoutFeedback>
        ))}
      </ScrollView>
      <View
        style={[
          styles.pAbsolute,
          styles.pointerEventsNone,
          {left: 0, right: 0, bottom: 0, paddingTop: SHADE_ABOVE_ROW},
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
          testID="friend-session-photo-dots"
        />
        {/* The page's label says all of this, the blackout included. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <SessionNumberBlock
            numbers={numbers}
            isOnPhoto
            rowStyle={styles.ph4}
            scaleStyle={{marginTop: SCALE_GAP}}
          />
        </View>
      </View>
      <PressableWithFeedback
        accessibilityLabel={translate('common.back')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onBackPress}
        style={[
          styles.pAbsolute,
          styles.alignItemsCenter,
          styles.justifyContentCenter,
          {
            top: buttonTop,
            left: BACK_LEFT,
            width: BACK_SIZE,
            height: BACK_SIZE,
            borderRadius: BACK_SIZE / 2,
          },
          StyleUtils.getBackgroundColorWithOpacityStyle(
            theme.photoScrim,
            BACK_OPACITY,
          ),
        ]}
        testID="friend-session-back">
        <Icon
          src={KirokuIcons.BackArrow}
          width={BACK_ICON_SIZE}
          height={BACK_ICON_SIZE}
          fill={theme.white}
        />
      </PressableWithFeedback>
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
            {
              top: buttonTop + (BACK_SIZE - COUNT_HEIGHT) / 2,
              paddingHorizontal: COUNT_PADDING,
              right: COUNT_RIGHT,
              height: COUNT_HEIGHT,
              borderRadius: COUNT_HEIGHT / 2,
            },
            StyleUtils.getBackgroundColorWithOpacityStyle(
              theme.photoScrim,
              COUNT_OPACITY,
            ),
          ]}
          testID="friend-session-photo-count">
          <Text
            style={[styles.textLabel, styles.textStrong, {color: theme.white}]}>
            {`${current + 1}/${photos.length}`}
          </Text>
        </PressableWithFeedback>
      ) : null}
    </View>
  );
}

FriendSessionPhotos.displayName = 'FriendSessionPhotos';

export default FriendSessionPhotos;
