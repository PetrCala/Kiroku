import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {PressableWithoutFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import SessionNumberBlock from '@components/SessionNumberBlock';
import SessionPhotoViewer from '@components/SessionPhotoViewer';
import type {SessionPhotoViewerPlaceholder} from '@components/SessionPhotoViewer';
import SwipeBackThroughPager from '@components/SwipeBackThroughPager';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {
  DrinkingSessionId,
  SessionPhoto,
  SessionPhotoId,
  SessionPhotos,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import SessionFeedPhotoImage from './SessionFeedPhotoImage';
import SessionPhotoDots from './SessionPhotoDots';
import useFeedPhotos from './useFeedPhotos';

/** The shapes a photo may take on a card, as width over height. */
const TALLEST_SHAPE = 4 / 5;
const WIDEST_SHAPE = 4 / 3;

/** The shade from its top to its bottom, where the number lies. */
const SHADE_STOPS = [
  {location: 0, opacity: 0},
  {location: 0.45, opacity: 0.62},
  {location: 1, opacity: 0.86},
];
const COUNT_OPACITY = 0.72;
const SCROLL_EVENT_THROTTLE = 16;

type SessionFeedPhotosProps = {
  sessionId: DrinkingSessionId;

  /** The session's photos, at least one */
  photos: SessionPhotos;

  /** The session's owner, or nothing when it's the user's own */
  ownerID?: UserID;

  /**
   * Whether the user's own photos can be removed from the viewer. Not on a
   * shared session, which takes no photo changes yet. Defaults to true.
   */
  canRemove?: boolean;

  /** What lies on the photo, and on the viewer a tap opens */
  numbers: SessionNumbers;
};

/** Width over height, within what a card allows. */
function getShape({w, h}: SessionPhoto): number {
  const shape = w > 0 && h > 0 ? w / h : WIDEST_SHAPE;
  return Math.min(Math.max(shape, TALLEST_SHAPE), WIDEST_SHAPE);
}

/**
 * A card's photos over its full width, with the number on them
 * (docs/session-feed.md, 8.4). Several swipe sideways in place, with a count
 * and dots that say so before anyone swipes. The oldest one
 * sets the height for all, from its stored size, so nothing moves when an image
 * loads or while swiping. A tap opens the one tapped in the viewer (8.8).
 *
 * A photo is loaded from its card-size file where that suits the frame
 * (`pickFeedPhotoFile`). The viewer always loads the photo's own file, and
 * shows a card-size file that has loaded here while it does.
 */
function SessionFeedPhotos({
  sessionId,
  photos: sessionPhotos,
  ownerID,
  canRemove = true,
  numbers,
}: SessionFeedPhotosProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const {photos, onLoadError} = useFeedPhotos(
    sessionId,
    sessionPhotos,
    ownerID,
  );
  // A photo that was removed may have been the one on screen.
  const current = Math.min(page, photos.length - 1);
  // The furthest one swiped to and the next: the rest aren't loaded until
  // somebody gets near them.
  const [furthest, setFurthest] = useState(0);
  // The photo open in the viewer. The card keys this component to its
  // session, so a list cell reused for another card starts with none open.
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  // The card-size files that have loaded here, and so are on the device.
  const [loadedCardFiles, setLoadedCardFiles] = useState<
    Record<SessionPhotoId, SessionPhotoViewerPlaceholder>
  >({});
  const shape = getShape(photos[0].photo);
  const frame = {width, height: width / shape};

  return (
    <View
      style={[styles.skeletonBG, StyleUtils.getAspectRatioStyle(shape)]}
      onLayout={({nativeEvent}) => setWidth(nativeEvent.layout.width)}
      testID={`session-feed-photos-${sessionId}`}>
      <SwipeBackThroughPager isAtStart={current === 0}>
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
              accessible={false}
              onPress={() => setViewerIndex(index)}
              style={[styles.h100, StyleUtils.getWidthStyle(width)]}>
              {!!photo.signed && width > 0 && index <= furthest + 1 && (
                <SessionFeedPhotoImage
                  path={photo.photo.path}
                  signed={photo.signed}
                  frame={frame}
                  onCardFileLoad={file =>
                    setLoadedCardFiles(previous =>
                      previous[photo.id]?.url === file.url
                        ? previous
                        : {
                            ...previous,
                            [photo.id]: {url: file.url, path: file.cacheKey},
                          },
                    )
                  }
                  onLoadError={() => onLoadError(photo)}
                />
              )}
            </PressableWithoutFeedback>
          ))}
        </ScrollView>
      </SwipeBackThroughPager>
      {photos.length > 1 && (
        <View
          style={[
            styles.sessionFeedPhotoCount,
            styles.pointerEventsNone,
            StyleUtils.getBackgroundColorWithOpacityStyle(
              theme.photoScrim,
              COUNT_OPACITY,
            ),
          ]}>
          <Text
            style={[styles.textLabel, styles.textStrong, styles.textOnPhoto]}
            testID={`session-feed-photo-count-${sessionId}`}>
            {`${current + 1}/${photos.length}`}
          </Text>
        </View>
      )}
      <View
        style={[styles.sessionFeedPhotoShade, styles.pointerEventsNone]}
        testID={`session-feed-photo-shade-${sessionId}`}>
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
          testID={`session-feed-photo-dots-${sessionId}`}
        />
        <SessionNumberBlock
          numbers={numbers}
          isOnPhoto
          rowStyle={styles.ph3}
          // Closer than on a plain card, where the number has only text above it.
          scaleStyle={styles.mt1Half}
          cardRadius={styles.sessionFeedCard.borderRadius}
        />
      </View>
      {viewerIndex !== null && (
        <SessionPhotoViewer
          photos={photos.map(({id, photo, signed}) => ({
            id,
            path: photo.path,
            w: photo.w,
            h: photo.h,
            url: signed?.url,
            placeholder: loadedCardFiles[id],
          }))}
          initialIndex={viewerIndex}
          sessionId={sessionId}
          ownerID={ownerID}
          canRemove={canRemove}
          numbers={numbers}
          onPhotoLoadError={photoId => {
            const failed = photos.find(({id}) => id === photoId);
            if (failed) {
              onLoadError(failed);
            }
          }}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </View>
  );
}

SessionFeedPhotos.displayName = 'SessionFeedPhotos';

export default SessionFeedPhotos;
export {getShape};
