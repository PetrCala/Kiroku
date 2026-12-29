import {Image} from 'expo-image';
import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated';
import type {RecapLineAxis} from '@components/MorningRecap/lineLayout';
import RecapDrinkIcon from '@components/MorningRecap/RecapDrinkIcon';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import formatNightTime from '@libs/SessionReplay/clockText';
import {getNightPhotos} from '@libs/SessionReplay/night';
import type {SessionNight} from '@libs/SessionReplay/night';
import variables from '@styles/variables';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import getNightLineLabel from './getNightLineLabel';
import {
  getNightMarkerX,
  getNightMarkGrowth,
  getNightTileGrowth,
} from './nightLineFrame';
import {getNightLineLayout, getNightLineTiles} from './nightLineLayout';
import type {
  NightLineLevel,
  NightLineMark,
  NightLineTile,
} from './nightLineLayout';

/** How big a mark or a tile starts as it comes in, against its full size */
const MARK_START_SCALE = 0.4;

const NO_PHOTOS: readonly FeedPhoto[] = [];

type NightMarkProps = {
  mark: NightLineMark;
  replay?: SessionReplayDrive;
};

/** A drink on the line, or several that stand too close to draw apart. */
function NightMark({mark, replay}: NightMarkProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {firstGroup} = mark;
  const time = replay?.time;
  const timeline = replay?.timeline;
  const growthStyle = useAnimatedStyle(() => {
    const growth =
      time && timeline
        ? getNightMarkGrowth(time.get(), timeline, firstGroup)
        : 1;
    return {
      opacity: growth > 0 ? 1 : 0,
      transform: [{scale: MARK_START_SCALE + (1 - MARK_START_SCALE) * growth}],
    };
  });

  return (
    <Animated.View
      style={[
        styles.sessionNightMark,
        styles.sessionNightLeft(mark.x),
        growthStyle,
      ]}
      testID={`session-night-mark-${mark.key}`}>
      <RecapDrinkIcon
        drinkKey={mark.drinkKey}
        size={variables.sessionNightMarkSize}
        fill={theme.textSupporting}
      />
      {mark.countText === undefined ? null : (
        <Text style={styles.sessionNightCount} numberOfLines={1}>
          {mark.countText}
        </Text>
      )}
    </Animated.View>
  );
}

type NightTileProps = {
  tile: NightLineTile;
  photo: FeedPhoto;
  replay?: SessionReplayDrive;
};

/** A photo over the line at its time. It comes in as a mark does. */
function NightTile({tile, photo, replay}: NightTileProps) {
  const styles = useThemeStyles();
  const {id} = tile;
  const time = replay?.time;
  const timeline = replay?.timeline;
  const growthStyle = useAnimatedStyle(() => {
    const growth =
      time && timeline ? getNightTileGrowth(time.get(), timeline, id) : 1;
    return {
      opacity: growth > 0 ? 1 : 0,
      transform: [{scale: MARK_START_SCALE + (1 - MARK_START_SCALE) * growth}],
    };
  });

  return (
    <Animated.View
      style={[
        styles.sessionNightTile,
        styles.sessionNightLeft(tile.x),
        growthStyle,
      ]}
      testID={`session-night-tile-${id}`}>
      <View style={[styles.sessionNightTileImage, styles.skeletonBG]}>
        {photo.signed ? (
          <Image
            // The same file under the same cache entry as on the top of the
            // page, so a photo shown there isn't downloaded again.
            source={{uri: photo.signed.url, cacheKey: photo.photo.path}}
            contentFit="cover"
            cachePolicy="memory-disk"
            style={styles.flex1}
          />
        ) : null}
      </View>
    </Animated.View>
  );
}

type NightLevelsProps = {
  levels: NightLineLevel[];
  width: number;
  axis: RecapLineAxis;
  replay?: SessionReplayDrive;
};

/**
 * The line in the colours of the levels the night reached. During a play it's
 * uncovered up to the marker, the way the bar is: a window slides in from the
 * left while the levels are held in place inside it. At rest it lies in its
 * place, moved by nothing.
 */
function NightLevels({levels, width, axis, replay}: NightLevelsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const time = replay?.time;
  const timeline = replay?.timeline;
  // How much of the line, from its right end, the marker hasn't got to yet,
  // in whole points so that the levels stay on the pixels they have at rest.
  const covered = useDerivedValue(() => {
    const x =
      time && timeline
        ? getNightMarkerX(time.get(), timeline, axis)
        : undefined;
    return x === undefined ? 0 : Math.round(Math.max(0, width - x));
  });
  const windowStyle = useAnimatedStyle(() => ({
    transform: [{translateX: -covered.get()}],
  }));
  const heldStyle = useAnimatedStyle(() => ({
    transform: [{translateX: covered.get()}],
  }));

  return (
    <View style={styles.sessionNightTrack} testID="session-night-levels">
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.overflowHidden, windowStyle]}
        testID="session-night-levels-window">
        <Animated.View
          style={[StyleSheet.absoluteFill, heldStyle]}
          testID="session-night-levels-held">
          {levels.map(({x, width: levelWidth, color}, index) => (
            <View
              // The levels of a night don't change places.
              // eslint-disable-next-line react/no-array-index-key
              key={index}
              style={styles.sessionNightLevel(
                x,
                levelWidth,
                color,
                getVisibleSwatchEdge(color, theme.cardBG, theme.text),
              )}
              testID={`session-night-level-${index}`}
            />
          ))}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

type NightMarkerProps = {
  axis: RecapLineAxis;
  replay: SessionReplayDrive;
};

/** What runs along the line while the night plays, at the night's time. */
function NightMarker({axis, replay}: NightMarkerProps) {
  const styles = useThemeStyles();
  const {time, timeline} = replay;
  const markerStyle = useAnimatedStyle(() => {
    const x = getNightMarkerX(time.get(), timeline, axis);
    return {
      opacity: x === undefined ? 0 : 1,
      transform: [{translateX: x ?? 0}],
    };
  });
  return (
    <Animated.View
      style={[styles.sessionNightMarker, markerStyle]}
      testID="session-night-marker"
    />
  );
}

type SessionNightLineProps = {
  night: SessionNight;

  /**
   * The session replay's drive (docs/session-replay.md, 8.3), the one the
   * page's number block has. During a play its marker runs along the line and
   * the marks come in as it passes them. With the clock at the end, and
   * without a drive, it's the line at rest.
   */
  replay?: SessionReplayDrive;

  /**
   * The photos on the top of the page, oldest first. The ones added on the
   * night stand over the line at their times (docs/session-replay.md, 9.4).
   * With none of them the line is as it is without this.
   */
  photos?: readonly FeedPhoto[];
};

/**
 * The line of a timed night: whole hours along it, the drinks standing at
 * their times (drinks close together share a mark with a count), and the line
 * in the colours of the levels the night had reached, in the owner's palette.
 * No time is written on a single drink. Photos added on the night stand in a
 * row over it, and none has its time written either.
 *
 * One picture to a screen reader, which hears the hours, how many drinks
 * there were between them and how many photos.
 */
function SessionNightLine({
  night,
  replay,
  photos = NO_PHOTOS,
}: SessionNightLineProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [width, setWidth] = useState<number>();
  const formatHour = (ts: Timestamp) => formatNightTime(ts, night.timezone);
  const layout =
    width === undefined
      ? undefined
      : getNightLineLayout(night, width, formatHour);
  const photosById = new Map(photos.map(photo => [photo.id, photo]));
  const nightPhotos = getNightPhotos(
    night,
    photos.map(({id, photo}) => ({id, ts: photo.added_at})),
  );

  const line = (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={getNightLineLabel(
        night,
        formatHour,
        translate,
        nightPhotos.length,
      )}
      onLayout={({nativeEvent}) => setWidth(nativeEvent.layout.width)}
      style={[styles.sessionNightLine, styles.pointerEventsNone]}
      testID="session-night-line">
      {layout ? (
        <>
          <NightLevels
            levels={layout.levels}
            width={layout.width}
            axis={layout.axis}
            replay={replay}
          />
          {layout.hours.map(({ts, x, label}) => (
            <View
              key={ts}
              style={[styles.sessionNightHour, styles.sessionNightLeft(x)]}>
              <View style={styles.sessionNightHourTick} />
              {label === undefined ? null : (
                <Text style={styles.sessionNightHourText} numberOfLines={1}>
                  {label}
                </Text>
              )}
            </View>
          ))}
          {layout.marks.map(mark => (
            <NightMark key={mark.key} mark={mark} replay={replay} />
          ))}
          {replay ? <NightMarker axis={layout.axis} replay={replay} /> : null}
        </>
      ) : null}
    </View>
  );
  if (nightPhotos.length === 0) {
    return line;
  }

  return (
    <View>
      {/* The line's own label says how many there are. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={[styles.sessionNightTiles, styles.pointerEventsNone]}
        testID="session-night-tiles">
        {layout
          ? getNightLineTiles(night, nightPhotos, layout.axis).map(tile => {
              const photo = photosById.get(tile.id);
              return photo ? (
                <NightTile
                  key={tile.id}
                  tile={tile}
                  photo={photo}
                  replay={replay}
                />
              ) : null;
            })
          : null}
      </View>
      {line}
    </View>
  );
}

SessionNightLine.displayName = 'SessionNightLine';

export default SessionNightLine;
export type {SessionNightLineProps};
