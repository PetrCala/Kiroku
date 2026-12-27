import React, {useEffect, useMemo, useState} from 'react';
import type {LayoutChangeEvent} from 'react-native';
import {View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import DateUtils from '@libs/DateUtils';
import {formatDayStartHour} from '@libs/DayBoundaryPreview';
import {formatDay} from '@libs/ZonedTime';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {
  getNight,
  getNightPreview,
  NIGHT_HOURS,
  NIGHT_START_HOUR,
} from './getNightPreview';
import type {NightDay, NightSide} from './getNightPreview';

/** The hours with a tick and a label of their own. */
const MARKED_HOURS = [
  CONST.DAY_BOUNDARY.MIDNIGHT,
  12,
] as const satisfies readonly DayStartHour[];

/** How long the line takes to an hour, and how long it waits at the first one. */
const SLIDE_DURATION = 250;
const SLIDE_DELAY = 500;

/** From the picture's lower edge up to the track. The hours are under it. */
const TRACK_FROM_BOTTOM = 58;

/** A weekday with its tile, which sits a little above the middle of its part. */
const DAY_HEIGHT = 22 + variables.dayBoundaryTileSize;
const DAY_RAISED_BY = 12;

/** The least a session takes on the track, and the gap in it on each side. */
const MIN_BAR_WIDTH = 16;
const BAR_GAP = 2;

/** An hour whose middle is closer to the line than this would touch the pill. */
const HOUR_CLEARANCE = 4 * variables.fontSizeLabel;
const HALF_HOUR_WIDTH = variables.dayBoundaryHourWidth / 2;
const HALF_TILE_SIZE = variables.dayBoundaryTileSize / 2;

/** How far into the night a day that starts at `hour` does so. */
const getHoursIntoNight = (hour: DayStartHour) => hour + 24 - NIGHT_START_HOUR;

type MovingPartProps = {
  /** Where the line is, in hours from the picture's left edge */
  position: SharedValue<number>;

  /** How wide the picture is */
  width: number;

  /** How far down it goes */
  top: number;
};

type NightDayTileProps = MovingPartProps & {
  side: NightSide;
  nightDay: NightDay;

  /** The sample night has weekdays and no dates */
  hasDate: boolean;
};

/** One of the two days: its weekday over its tile from the calendar. */
function NightDayTile({
  position,
  width,
  top,
  side,
  nightDay: {day, units, marking},
  hasDate,
}: NightDayTileProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate, preferredLocale} = useLocalize();
  // In the middle of its part. With whole hours up to noon that part is never
  // less than a quarter of the picture, which leaves the tile room on any phone.
  const slideStyle = useAnimatedStyle(() => {
    const line = (position.get() / NIGHT_HOURS) * width;
    const middle = side === 'left' ? line / 2 : (line + width) / 2;
    return {transform: [{translateX: middle - HALF_TILE_SIZE}]};
  });

  return (
    <Animated.View
      style={[
        styles.dayBoundaryPreviewDay,
        StyleUtils.getTop(top),
        slideStyle,
      ]}>
      <Text style={styles.microCapsLabel} numberOfLines={1}>
        {formatDay(
          day,
          translate('dayBoundary.weekdayFormat'),
          DateUtils.getDateFnsLocale(preferredLocale),
        )}
      </Text>
      <View
        style={[
          StyleUtils.getSessionsCalendarDayCellStyle(marking, false),
          styles.dayBoundaryPreviewTile,
        ]}
        testID={`day-boundary-tile-${side}`}>
        {hasDate ? (
          <Text
            style={[
              styles.sessionsCalendarDayText,
              StyleUtils.getSessionsCalendarDayLabelStyle(marking, false),
              styles.dayBoundaryPreviewTileLabel,
            ]}>
            {Number(day.slice(8, 10))}
          </Text>
        ) : null}
        {units > 0 ? (
          <Text
            style={[
              styles.sessionsCalendarDayText,
              StyleUtils.getSessionsCalendarDayUnitsTextStyle(marking),
              styles.dayBoundaryPreviewTileUnits,
            ]}>
            {(Number.isInteger(units) ? units : units.toFixed(1)).toString()}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** An hour under the track. It leaves while the pill is on or next to it. */
function MarkedHour({
  position,
  width,
  top,
  hour,
}: MovingPartProps & {hour: DayStartHour}) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const hoursIntoNight = getHoursIntoNight(hour);
  const fadeStyle = useAnimatedStyle(() => {
    const distance =
      (Math.abs(position.get() - hoursIntoNight) / NIGHT_HOURS) * width;
    return {opacity: distance < HOUR_CLEARANCE ? 0 : 1};
  });

  return (
    <Animated.View
      style={[
        styles.dayBoundaryPreviewHour,
        StyleUtils.getTop(top),
        StyleUtils.getLeft(
          (hoursIntoNight / NIGHT_HOURS) * width - HALF_HOUR_WIDTH,
        ),
        fadeStyle,
      ]}>
      <Text style={styles.dayBoundaryPreviewHourText}>
        {formatDayStartHour(hour)}
      </Text>
    </Animated.View>
  );
}

type DayBoundaryPreviewProps = {
  /** The user's own sessions */
  sessions: DrinkingSessionList | undefined;

  /** Their preferences, for the units and the colours of the calendar */
  preferences: Preferences;

  /** The chosen hour */
  hour: DayStartHour;

  /** An hour to start on, before the line slides to the chosen one */
  openFrom?: DayStartHour;

  /** How tall the picture is, without `topInset` */
  height: number;

  /** What it runs under at the top, which is the status bar */
  topInset?: number;

  /** How far down from there something lies over its corner */
  clearance?: number;
};

/**
 * A night from 18:00 to 18:00 and the line at which its one day turns into the
 * next. The user's sessions are on the track in the colour of the day they
 * count in, and each day is its tile from the calendar, so moving the line
 * shows what an hour does to both.
 *
 * It says nothing that the text beside it doesn't, so screen readers skip it.
 */
function DayBoundaryPreview({
  sessions,
  preferences,
  hour,
  openFrom,
  height,
  topInset = 0,
  clearance = 0,
}: DayBoundaryPreviewProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const isReducedMotion = useReducedMotion();
  const palette = useResolvedPalette(preferences);
  // The app's width until the picture has been measured.
  const {windowWidth} = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const width = measuredWidth ?? windowWidth;

  const [isAtFirstHour, setIsAtFirstHour] = useState(
    openFrom !== undefined && !isReducedMotion,
  );
  const shownHour = isAtFirstHour && openFrom !== undefined ? openFrom : hour;
  const target = getHoursIntoNight(shownHour);
  const position = useSharedValue(target);

  useEffect(() => {
    if (!isAtFirstHour) {
      return;
    }
    const timer = setTimeout(() => setIsAtFirstHour(false), SLIDE_DELAY);
    return () => clearTimeout(timer);
  }, [isAtFirstHour]);

  useEffect(() => {
    position.set(
      isReducedMotion ? target : withTiming(target, {duration: SLIDE_DURATION}),
    );
  }, [position, target, isReducedMotion]);

  // Over the whole history, so not again on every step of the picker.
  const night = useMemo(() => getNight(sessions), [sessions]);
  const {left, right, bars} = getNightPreview(night, shownHour, {
    ...preferences,
    session_color_palette: palette,
  });

  const trackTop = topInset + height - TRACK_FROM_BOTTOM;
  const daysTop =
    topInset +
    Math.max(
      (height - TRACK_FROM_BOTTOM - DAY_HEIGHT) / 2 - DAY_RAISED_BY,
      clearance,
    );
  const hoursTop = trackTop + 18;

  const dayBeforeStyle = useAnimatedStyle(() => ({
    transform: [{translateX: (position.get() / NIGHT_HOURS) * width - width}],
  }));
  const lineStyle = useAnimatedStyle(() => ({
    transform: [{translateX: (position.get() / NIGHT_HOURS) * width - 1}],
  }));
  const pillStyle = useAnimatedStyle(() => ({
    transform: [
      {translateX: (position.get() / NIGHT_HOURS) * width - HALF_HOUR_WIDTH},
    ],
  }));

  const daySides = {
    left: {nightDay: left, background: theme.cardBG},
    right: {nightDay: right, background: theme.cardSoftBG},
  };

  return (
    <View
      style={[
        styles.dayBoundaryPreview,
        StyleUtils.getHeight(topInset + height),
      ]}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event: LayoutChangeEvent) =>
        setMeasuredWidth(event.nativeEvent.layout.width)
      }
      testID="day-boundary-preview">
      <Animated.View
        style={[styles.dayBoundaryPreviewDayBefore, dayBeforeStyle]}
      />
      <NightDayTile
        side="left"
        nightDay={left}
        hasDate={!night.isSample}
        position={position}
        width={width}
        top={daysTop}
      />
      <NightDayTile
        side="right"
        nightDay={right}
        hasDate={!night.isSample}
        position={position}
        width={width}
        top={daysTop}
      />
      <View
        style={[styles.dayBoundaryPreviewTrack, StyleUtils.getTop(trackTop)]}
      />
      {MARKED_HOURS.map(markedHour => (
        <View
          key={markedHour}
          style={[
            styles.dayBoundaryPreviewTick,
            StyleUtils.getTop(trackTop - 6),
            StyleUtils.getLeft(
              (getHoursIntoNight(markedHour) / NIGHT_HOURS) * width - 1,
            ),
          ]}
        />
      ))}
      {bars.map(({sessionId, start, end, side}) => {
        const {nightDay, background} = daySides[side];
        const barWidth = Math.max(
          ((end - start) / NIGHT_HOURS) * width,
          MIN_BAR_WIDTH,
        );
        const barLeft = Math.min(
          (start / NIGHT_HOURS) * width,
          width - barWidth,
        );
        const {backgroundColor} = StyleUtils.getSessionsCalendarDayCellStyle(
          nightDay.marking,
          false,
        );
        return (
          <View
            key={sessionId}
            style={[
              styles.dayBoundaryPreviewBarGap,
              StyleUtils.getTop(trackTop - 7 - BAR_GAP),
              StyleUtils.getLeft(barLeft - BAR_GAP),
              StyleUtils.getWidthStyle(barWidth + 2 * BAR_GAP),
              StyleUtils.getBackgroundColorStyle(background),
            ]}>
            <View
              style={[
                styles.dayBoundaryPreviewBar,
                StyleUtils.getBackgroundColorStyle(
                  backgroundColor ?? nightDay.marking.color ?? theme.border,
                ),
              ]}
              testID={`day-boundary-bar-${side}`}
            />
          </View>
        );
      })}
      {MARKED_HOURS.map(markedHour => (
        <MarkedHour
          key={markedHour}
          hour={markedHour}
          position={position}
          width={width}
          top={hoursTop}
        />
      ))}
      <Animated.View
        style={[
          styles.dayBoundaryPreviewLine,
          StyleUtils.getTop(topInset),
          StyleUtils.getHeight(hoursTop - topInset),
          lineStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.dayBoundaryPreviewHour,
          StyleUtils.getTop(hoursTop - 2),
          pillStyle,
        ]}>
        <View style={styles.dayBoundaryPreviewPill}>
          <Text style={styles.dayBoundaryPreviewPillText}>
            {formatDayStartHour(shownHour)}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

DayBoundaryPreview.displayName = 'DayBoundaryPreview';

export default DayBoundaryPreview;
