import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated';
import type {RecapLineAxis} from '@components/MorningRecap/lineLayout';
import RecapDrinkIcon from '@components/MorningRecap/RecapDrinkIcon';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import {formatNightHour} from '@libs/SessionReplay/clockText';
import type {SessionNight} from '@libs/SessionReplay/night';
import variables from '@styles/variables';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import getNightLineLabel from './getNightLineLabel';
import {getNightMarkerX, getNightMarkGrowth} from './nightLineFrame';
import {getNightLineLayout} from './nightLineLayout';
import type {NightLineLevel, NightLineMark} from './nightLineLayout';

/** How big a mark starts as it comes in, against its full size */
const MARK_START_SCALE = 0.4;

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
        style={[StyleSheet.absoluteFill, styles.overflowHidden, windowStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, heldStyle]}>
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
   * The session replay's drive (docs/session-replay.md, 5.3), the one the
   * page's number block has. During a play its marker runs along the line and
   * the marks come in as it passes them. With the clock at the end, and
   * without a drive, it's the line at rest.
   */
  replay?: SessionReplayDrive;

  /** Whether the hours are told on a 24-hour clock. The app's are. */
  is24Hour?: boolean;
};

/**
 * The line of a timed night: whole hours along it, the drinks standing at
 * their times (drinks close together share a mark with a count), and the line
 * in the colours of the levels the night had reached, in the owner's palette.
 * No time is written on a single drink.
 *
 * One picture to a screen reader, which hears the hours and how many drinks
 * there were between them.
 */
function SessionNightLine({
  night,
  replay,
  is24Hour = true,
}: SessionNightLineProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [width, setWidth] = useState<number>();
  const formatHour = (ts: Timestamp) =>
    formatNightHour(ts, night.timezone, is24Hour);
  const layout =
    width === undefined
      ? undefined
      : getNightLineLayout(night, width, formatHour);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={getNightLineLabel(night, formatHour, translate)}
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
}

SessionNightLine.displayName = 'SessionNightLine';

export default SessionNightLine;
export type {SessionNightLineProps};
