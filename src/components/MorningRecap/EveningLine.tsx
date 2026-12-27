import React, {useEffect, useId, useState} from 'react';
import type {Ref} from 'react';
import {StyleSheet, View} from 'react-native';
import type {SharedValue} from 'react-native-reanimated';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import {getLineLayout, getLineWidth, getLineX} from './lineLayout';
import type {
  RecapAddedMark,
  RecapLineBand,
  RecapLineHour,
  RecapLineLayout,
} from './lineLayout';
import LineMark, {
  CURRENT_MS,
  fadeTo,
  getProgress,
  MOVE_MS,
  moveTo,
} from './LineMark';
import type {LineMarkArrival} from './LineMark';
import type {RecapLineModel} from './types';

const BAND_FADE_MS = 300;

/** Marks that change together follow each other by this much. */
const STAGGER_MS = 60;

/** How strong the band is, and an open one at its two ends */
const BAND_OPACITY = 0.14;
const OPEN_BAND_START_OPACITY = 0.16;
const OPEN_BAND_END_OPACITY = 0.03;

/** The hours past the line's end are at full strength this far before they've slid away, in points. */
const TAIL_FADE_DISTANCE = 48;

/** The marker goes once the clock is at the first drink. */
const HEAD_FADE_MS = 220;

/**
 * What the opening needs from the line. The line draws every frame of it from
 * `time` alone, on the UI thread. Leave it out once the opening has landed:
 * its last frame and the line at rest look the same.
 */
type EveningLineOpening = {
  /** Milliseconds since the opening began. It runs evenly. */
  time: SharedValue<number>;

  /** When the line fades in, in ms */
  fadeIn: {start: number; end: number};

  /**
   * The clock running back to the first drink. Left out with reduced motion:
   * the line then only fades in, already as it will stay.
   */
  rewind?: {
    /** How long the opening takes, in ms */
    duration: number;

    /** Where the clock starts */
    now: Timestamp;

    /** What the clock's at, every `clockStep` ms from 0 on. The line reads between two of them. */
    clock: Timestamp[];
    clockStep: number;

    /**
     * When the clock gets to each logged mark, in ms: one for each entry of
     * `getLineLayout(...).logged`, in the same order
     */
    hits: number[];
  };
};

type EveningLineProps = {
  model: RecapLineModel;

  /** How wide the recap is. The line takes its own width from it: see `getLineWidth`. */
  containerWidth: number;

  /** The line is one picture to a screen reader, and this is what it says. */
  accessibilityLabel: string;

  /**
   * A drink that has just been added and the point it drops from, in points
   * from the line's top left corner. It counts only when it arrives together
   * with the model that has the drink. It can stay set afterwards.
   */
  dropFrom?: {id: string; x: number; y: number};

  opening?: EveningLineOpening;

  /** The line's own box, for measuring `dropFrom` against */
  ref?: Ref<View>;

  testID?: string;
};

/** What the line remembers of its added marks, to tell what's new and what's gone. */
type AddedMarksState = {
  signature: string;
  marks: RecapAddedMark[];
  arrivals: Record<string, LineMarkArrival>;

  /** Marks whose drinks are now part of a pill. They close up into it. */
  leaving: RecapAddedMark[];
};

function getSignature(marks: RecapAddedMark[]): string {
  return marks.map(({key, ids}) => `${key}=${ids.join('+')}`).join();
}

/** The pill a mark's drink has gone into. */
function findPillOf(
  mark: RecapAddedMark,
  marks: RecapAddedMark[],
): RecapAddedMark | undefined {
  return marks.find(
    ({ids}) => ids.length > 1 && mark.ids.every(id => ids.includes(id)),
  );
}

function getNextAddedMarks(
  before: AddedMarksState,
  marks: RecapAddedMark[],
  dropFrom: EveningLineProps['dropFrom'],
  isReducedMotion: boolean,
): AddedMarksState {
  const keys = new Set(marks.map(({key}) => key));
  const known = [...before.marks, ...before.leaving];
  const knownKeys = new Set(known.map(({key}) => key));
  const knownIds = new Set(known.flatMap(({ids}) => ids));

  const arrivals: Record<string, LineMarkArrival> = {};
  marks.forEach(({key, ids}) => {
    if (dropFrom && ids.includes(dropFrom.id) && !knownIds.has(dropFrom.id)) {
      const {id, x, y} = dropFrom;
      arrivals[key] = {id, from: isReducedMotion ? undefined : {x, y}};
    } else if (!knownKeys.has(key)) {
      arrivals[key] = {id: key};
    }
  });

  const leaving = isReducedMotion
    ? []
    : known.filter(
        mark =>
          !keys.has(mark.key) &&
          mark.ids.length === 1 &&
          !!findPillOf(mark, marks),
      );
  return {signature: getSignature(marks), marks, arrivals, leaving};
}

/** The clock's time at `time`, read between the two nearest entries. */
function getClockAt(time: number, clock: number[], step: number): number {
  'worklet';

  const last = clock.length - 1;
  const at = Math.max(0, Math.min(last, time / step));
  const index = Math.floor(at);
  const before = clock[index];
  return before + (clock[Math.min(last, index + 1)] - before) * (at - index);
}

function LineHours({hours}: {hours: RecapLineHour[]}) {
  const styles = useThemeStyles();
  return hours.map(({ts, x, label}) => (
    <View key={ts} style={[styles.recapLineHour, styles.recapLineLeft(x)]}>
      <View style={styles.recapLineHourTick} />
      {label !== undefined && (
        <Text style={styles.recapLineHourText} numberOfLines={1}>
          {label}
        </Text>
      )}
    </View>
  ));
}

/** The light behind the stretch that's asked about. */
function LineBand({band, isSmall}: {band?: RecapLineBand; isSmall: boolean}) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const gradientId = `recap-band-${useId().replace(/\W/g, '')}`;
  const isVisible = !!band;
  // It keeps its place while it fades out.
  const [shown, setShown] = useState(band);
  if (
    band &&
    (band.x !== shown?.x ||
      band.width !== shown.width ||
      band.isOpen !== shown.isOpen)
  ) {
    setShown(band);
  }

  const opacity = useSharedValue(isVisible ? 1 : 0);
  useEffect(() => {
    opacity.set(fadeTo(isVisible ? 1 : 0, BAND_FADE_MS));
  }, [isVisible, opacity]);
  const opacityStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));

  if (!shown) {
    return null;
  }
  return (
    <Animated.View
      style={[
        styles.recapLineBand,
        isSmall && styles.recapLineBandSmall,
        !shown.isOpen && [
          styles.recapLineBandClosed,
          StyleUtils.getBackgroundColorWithOpacityStyle(
            theme.recapAccent,
            BAND_OPACITY,
          ),
        ],
        styles.recapLineLeft(shown.x),
        StyleUtils.getWidthStyle(shown.width),
        opacityStyle,
      ]}>
      {!!shown.isOpen && (
        // As SVG, because on web the app's `LinearGradient` only runs downwards.
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop
                offset="0%"
                stopColor={theme.recapAccent}
                stopOpacity={OPEN_BAND_START_OPACITY}
              />
              <Stop
                offset="100%"
                stopColor={theme.recapAccent}
                stopOpacity={OPEN_BAND_END_OPACITY}
              />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      )}
    </Animated.View>
  );
}

/** The night from its first drink to its end, with a cap that slides along with the end. */
function LineSpan({
  span,
  isReducedMotion,
}: {
  span: RecapLineLayout['span'];
  isReducedMotion: boolean;
}) {
  const styles = useThemeStyles();
  const {x, width: targetWidth, isVisible} = span;
  const width = useSharedValue(targetWidth);
  const opacity = useSharedValue(isVisible ? 1 : 0);

  useEffect(() => {
    width.set(isReducedMotion ? targetWidth : moveTo(targetWidth, MOVE_MS));
  }, [isReducedMotion, targetWidth, width]);
  useEffect(() => {
    opacity.set(fadeTo(isVisible ? 1 : 0, CURRENT_MS));
  }, [isVisible, opacity]);
  const spanStyle = useAnimatedStyle(() => ({
    width: width.get(),
    opacity: opacity.get(),
  }));

  return (
    <Animated.View
      style={[styles.recapLineSpan, styles.recapLineLeft(x), spanStyle]}>
      <View style={styles.recapLineCap} />
    </Animated.View>
  );
}

/**
 * The line of the evening: its hours, the drinks that were logged, the ones
 * added this morning, the stretch being asked about and the night's end.
 * `getLineLayout` says where everything sits, and this moves it there.
 */
function EveningLine({
  model,
  containerWidth,
  accessibilityLabel,
  dropFrom,
  opening,
  ref,
  testID,
}: EveningLineProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const isReducedMotion = useReducedMotion();
  const layout = getLineLayout(
    model,
    getLineWidth(containerWidth),
    containerWidth,
  );
  const {width, metrics, axis, logged, added} = layout;
  const {markSize, iconSize, isSmall} = metrics;

  const [addedState, setAddedState] = useState<AddedMarksState>(() => ({
    signature: getSignature(added),
    marks: added,
    arrivals: {},
    leaving: [],
  }));
  if (addedState.signature !== getSignature(added)) {
    setAddedState(
      getNextAddedMarks(addedState, added, dropFrom, isReducedMotion),
    );
  }
  const {arrivals, leaving} = addedState;
  useEffect(() => {
    if (leaving.length === 0) {
      return undefined;
    }
    const timer = setTimeout(
      () => setAddedState(state => ({...state, leaving: []})),
      MOVE_MS,
    );
    return () => clearTimeout(timer);
  }, [leaving]);

  // How many marks were whole before the last change, to tell which ones
  // changed together.
  const wholeCount = logged.filter(({isDot}) => !isDot).length;
  const [whole, setWhole] = useState({count: wholeCount, before: wholeCount});
  if (whole.count !== wholeCount) {
    setWhole({count: wholeCount, before: whole.count});
  }
  const firstChanged = Math.min(whole.count, whole.before);
  const lastChanged = Math.max(whole.count, whole.before) - 1;

  const time = opening?.time;
  const fadeInStart = opening?.fadeIn.start ?? 0;
  const fadeInEnd = opening?.fadeIn.end ?? 0;
  const rewind = opening?.rewind;
  const clock = rewind?.clock;
  const clockStep = rewind?.clockStep ?? 1;
  const firstHit = rewind?.hits.at(0) ?? 0;

  // Where the clock is on the line. Past the line's end the marker stands
  // still there, and the line slides under it by the rest.
  const clockX = useDerivedValue(() =>
    time && clock
      ? getLineX(axis, getClockAt(time.get(), clock, clockStep))
      : axis.end,
  );
  const slidingStyle = useAnimatedStyle(() => ({
    opacity: time ? getProgress(time.get(), fadeInStart, fadeInEnd) : 1,
    transform: [{translateX: Math.min(0, axis.end - clockX.get())}],
  }));
  const tailStyle = useAnimatedStyle(() => ({
    opacity: Math.max(
      0,
      Math.min(1, (clockX.get() - axis.end) / TAIL_FADE_DISTANCE),
    ),
  }));
  const headStyle = useAnimatedStyle(() => ({
    opacity: time
      ? getProgress(time.get(), fadeInStart, fadeInEnd) *
        (1 - getProgress(time.get(), firstHit, firstHit + HEAD_FADE_MS))
      : 0,
    transform: [{translateX: Math.min(axis.end, clockX.get())}],
  }));

  const markSizes = {size: markSize, iconSize, isSmall, isReducedMotion};
  return (
    <View
      ref={ref}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[
        styles.recapLine,
        styles.pointerEventsNone,
        StyleUtils.getWidthStyle(width),
      ]}>
      <Animated.View style={[StyleSheet.absoluteFill, slidingStyle]}>
        <View style={styles.recapLineAxis} />
        <LineHours hours={layout.hours} />
        {!!rewind && (
          <Animated.View style={[StyleSheet.absoluteFill, tailStyle]}>
            <View
              style={[
                styles.recapLineAxis,
                styles.recapLineLeft(width),
                StyleUtils.getWidthStyle(
                  Math.max(0, getLineX(axis, rewind.now) - width),
                ),
              ]}
            />
            <LineHours hours={layout.hoursUntilNow} />
          </Animated.View>
        )}
      </Animated.View>

      <LineBand band={layout.band} isSmall={isSmall} />
      <LineSpan span={layout.span} isReducedMotion={isReducedMotion} />

      <Animated.View style={[StyleSheet.absoluteFill, slidingStyle]}>
        {logged.map((mark, index) => (
          <LineMark
            key={mark.key}
            testID={`recap-mark-${mark.key}`}
            // eslint-disable-next-line react/jsx-props-no-spreading
            {...markSizes}
            x={mark.x}
            width={markSize}
            drinkKey={mark.drinkKey}
            label={String(mark.count)}
            isDot={mark.isDot}
            isCurrent={mark.isCurrent}
            delay={
              index >= firstChanged && index <= lastChanged
                ? (index - firstChanged) * STAGGER_MS
                : 0
            }
            opening={
              time && rewind
                ? {
                    time,
                    hit: rewind.hits.at(index) ?? 0,
                    duration: rewind.duration,
                    staysWhole: index === 0,
                  }
                : undefined
            }
          />
        ))}
        {[
          ...added,
          ...leaving.filter(mark => !added.some(({key}) => key === mark.key)),
        ].map(mark => {
          const isLeaving = !added.includes(mark);
          return (
            <LineMark
              key={mark.key}
              testID={`recap-mark-${mark.key}`}
              // eslint-disable-next-line react/jsx-props-no-spreading
              {...markSizes}
              isAdded
              x={isLeaving ? (findPillOf(mark, added)?.x ?? mark.x) : mark.x}
              width={mark.width}
              drinkKey={mark.drinkKey}
              label={mark.label}
              isDot={mark.isDot}
              arrival={arrivals[mark.key]}
              isLeaving={isLeaving}
            />
          );
        })}
      </Animated.View>

      {!!rewind && <Animated.View style={[styles.recapLineHead, headStyle]} />}
    </View>
  );
}

EveningLine.displayName = 'EveningLine';

export type {EveningLineOpening, EveningLineProps};
export default EveningLine;
