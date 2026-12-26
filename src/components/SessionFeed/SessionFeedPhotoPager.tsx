import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
import {PressableWithoutFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import type {SessionPhotoViewerPlaceholder} from '@components/SessionPhotoViewer';
import SwipeBackThroughPager from '@components/SwipeBackThroughPager';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionPhoto, SessionPhotoId} from '@src/types/onyx';
import SessionFeedPhotoImage from './SessionFeedPhotoImage';
import type {FeedPhoto} from './useFeedPhotos';

/** The shapes a photo may take on a card, as width over height. */
const TALLEST_SHAPE = 4 / 5;
const WIDEST_SHAPE = 4 / 3;

const COUNT_OPACITY = 0.72;
const SCROLL_EVENT_THROTTLE = 16;

/** What the viewer needs to open over the photos. */
type OpenPhotoViewer<TPhoto extends FeedPhoto> = {
  /** The photo that was tapped, as it was then */
  photo: TPhoto;

  /** Its place among them, as it was then */
  index: number;

  /** The card-size files that have loaded here, and so are on the device */
  placeholders: Record<SessionPhotoId, SessionPhotoViewerPlaceholder>;

  onClose: () => void;
};

type SessionFeedPhotoPagerProps<TPhoto extends FeedPhoto> = {
  /** What the card is known by, which ends the ids its parts are found by */
  cardId: string;

  /** The photos in order, at least one */
  photos: TPhoto[];

  /** Called when a photo's own file won't load */
  onLoadError: (photo: TPhoto) => void;

  /** What lies on the photos while this one is on screen. Lets touches through */
  renderOnPhoto: (current: number) => ReactNode;

  /** The viewer, once a photo is tapped */
  renderViewer: (viewer: OpenPhotoViewer<TPhoto>) => ReactNode;
};

/** Width over height, within what a card allows. */
function getShape({w, h}: SessionPhoto): number {
  const shape = w > 0 && h > 0 ? w / h : WIDEST_SHAPE;
  return Math.min(Math.max(shape, TALLEST_SHAPE), WIDEST_SHAPE);
}

/**
 * Photos over a card's full width (docs/session-feed.md, 8.4). Several swipe
 * sideways in place, with a count that says so before anyone swipes. The first
 * one sets the height for all, from its stored size, so nothing moves when an
 * image loads or while swiping.
 *
 * A photo is loaded from its card-size file where that suits the frame
 * (`pickFeedPhotoFile`). The viewer always loads the photo's own file, and
 * shows a card-size file that has loaded here while it does.
 */
function SessionFeedPhotoPager<TPhoto extends FeedPhoto>({
  cardId,
  photos,
  onLoadError,
  renderOnPhoto,
  renderViewer,
}: SessionFeedPhotoPagerProps<TPhoto>) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  // A photo that was removed may have been the one on screen.
  const current = Math.min(page, photos.length - 1);
  // The furthest one swiped to and the next: the rest aren't loaded until
  // somebody gets near them.
  const [furthest, setFurthest] = useState(0);
  // The photo open in the viewer. The card keys its photos to its session, so a
  // list cell reused for another card starts with none open.
  const [opened, setOpened] = useState<{photo: TPhoto; index: number}>();
  const [placeholders, setPlaceholders] = useState<
    Record<SessionPhotoId, SessionPhotoViewerPlaceholder>
  >({});
  const shape = getShape(photos[0].photo);
  const frame = {width, height: width / shape};

  return (
    <View
      style={[styles.skeletonBG, StyleUtils.getAspectRatioStyle(shape)]}
      onLayout={({nativeEvent}) => setWidth(nativeEvent.layout.width)}
      testID={`session-feed-photos-${cardId}`}>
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
              onPress={() => setOpened({photo, index})}
              style={[styles.h100, StyleUtils.getWidthStyle(width)]}>
              {!!photo.signed && width > 0 && index <= furthest + 1 && (
                <SessionFeedPhotoImage
                  path={photo.photo.path}
                  signed={photo.signed}
                  frame={frame}
                  onCardFileLoad={file =>
                    setPlaceholders(previous =>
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
            testID={`session-feed-photo-count-${cardId}`}>
            {`${current + 1}/${photos.length}`}
          </Text>
        </View>
      )}
      {renderOnPhoto(current)}
      {!!opened &&
        renderViewer({
          ...opened,
          placeholders,
          onClose: () => setOpened(undefined),
        })}
    </View>
  );
}

SessionFeedPhotoPager.displayName = 'SessionFeedPhotoPager';

export default SessionFeedPhotoPager;
export type {OpenPhotoViewer};
