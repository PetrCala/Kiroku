import React from 'react';
import type {ReactNode} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import type {SharedValue} from 'react-native-reanimated';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import {getOpeningFrame} from './openingTimeline';
import type {OpeningTimeline} from './openingTimeline';

/** What a piece of the recap draws the opening from. Left out once it has landed. */
type RecapOpeningDrive = {
  /** Milliseconds since the opening began */
  time: SharedValue<number>;
  timeline: OpeningTimeline;
};

/**
 * The pieces the opening brings in, each in its own way:
 * - `kicker`: "Last night", with the night's name
 * - `morning`: "This morning" and today's date, which go as the line settles
 * - `night`: the night's name and the line under it, which come then
 * - `clock`: faint while it runs, whole once it slows down
 * - `count`: the line under the clock
 * - `landing`: what arrives last and only fades in
 * - `landingRise`: what arrives last and rises into its place
 */
type RecapOpeningPartName =
  | 'kicker'
  | 'morning'
  | 'night'
  | 'clock'
  | 'count'
  | 'landing'
  | 'landingRise';

type RecapOpeningPartProps = {
  part: RecapOpeningPartName;
  drive: RecapOpeningDrive | undefined;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * A piece of the first screen that the opening fades or moves in. Without a
 * `drive` it's at rest, which is also what the opening's last frame draws, so
 * nothing changes when the opening lands.
 */
function RecapOpeningPart({
  part,
  drive,
  style,
  children,
}: RecapOpeningPartProps) {
  const time = drive?.time;
  const timeline = drive?.timeline;
  // A part keeps to the same style keys in every frame. Only the ones that
  // rise have a transform: text under one is drawn a little differently on web.
  const partStyle = useAnimatedStyle(() => {
    const frame = time && timeline && getOpeningFrame(time.get(), timeline);
    if (part === 'landingRise') {
      return {
        opacity: frame ? frame.landing : 1,
        transform: [{translateY: frame ? frame.landingRise : 0}],
      };
    }
    if (!frame) {
      // Only the morning's title isn't part of the first screen.
      return {opacity: part === 'morning' ? 0 : 1};
    }
    return {opacity: frame[part]};
  });

  return <Animated.View style={[style, partStyle]}>{children}</Animated.View>;
}

RecapOpeningPart.displayName = 'RecapOpeningPart';

export default RecapOpeningPart;
export type {RecapOpeningDrive, RecapOpeningPartName, RecapOpeningPartProps};
