import {Image} from 'expo-image';
import React from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import {getReplayPhotoOpacity} from '@libs/SessionReplay/photos';
import type {ReplayPhotoJoins} from '@libs/SessionReplay/photos';
import type {PhotoStep} from './useSessionPagePhotoSteps';

type CoverImageProps = {
  photo: FeedPhoto;
  onLoad: (photoId: string) => void;
};

/**
 * A photo as the pager draws it. The pager's own image has the same cache
 * entry, so the file is downloaded once.
 */
function CoverImage({photo, onLoad}: CoverImageProps) {
  const styles = useThemeStyles();
  return photo.signed ? (
    <Image
      source={{uri: photo.signed.url, cacheKey: photo.photo.path}}
      contentFit="cover"
      cachePolicy="memory-disk"
      style={styles.flex1}
      onLoad={() => onLoad(photo.id)}
    />
  ) : null;
}

type StepProps = {
  item: PhotoStep;
  replay?: SessionReplayDrive;
  joins: SharedValue<ReplayPhotoJoins>;
  onLoad: (photoId: string) => void;
  testID: string;
};

/** One photo stepping in: it fades in over the photos before it when its moment comes. */
function Step({item, replay, joins, onLoad, testID}: StepProps) {
  const time = replay?.time;
  const timeline = replay?.timeline;
  const {step, photo} = item;
  const fadeStyle = useAnimatedStyle(() => ({
    opacity:
      time && timeline
        ? getReplayPhotoOpacity(
            time.get(),
            step,
            timeline,
            joins.get()[step.id],
          )
        : 0,
  }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, fadeStyle]}
      testID={`${testID}-photo-step-${photo.id}`}>
      <CoverImage photo={photo} onLoad={onLoad} />
    </Animated.View>
  );
}

type SessionPagePhotoStepsProps = {
  /**
   * The page's play, the one its number block has. A page that opened settled
   * has none until its night is played, and the images are here before that, to
   * have loaded by then.
   */
  replay?: SessionReplayDrive;

  /** The photo the play starts on, under the others */
  firstPhoto: FeedPhoto;

  /** The photos that step in, in the play's order: a later one lies over an earlier one */
  steps: PhotoStep[];

  joins: SharedValue<ReplayPhotoJoins>;

  /**
   * Whether they cover the pager now. When they don't they're only unseen, so
   * the end of a play replaces no view.
   */
  isShown: boolean;

  /** An image has loaded, which a photo needs to join a play */
  onLoad: (photoId: string) => void;

  testID: string;
};

/**
 * What covers the pager while a timed night with photos plays
 * (docs/session-replay.md, 9.2): the first photo, and over it the ones that
 * step in, each drawn from the play's one clock. With the first photo at the
 * bottom nothing of the pager is seen, which is on its way to the photo the
 * play rests on. They take no touches, so a swipe or a tap goes to the pager,
 * and a screen reader doesn't hear them: the pager says the same.
 */
function SessionPagePhotoSteps({
  replay,
  firstPhoto,
  steps,
  joins,
  isShown,
  onLoad,
  testID,
}: SessionPagePhotoStepsProps) {
  const styles = useThemeStyles();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[
        StyleSheet.absoluteFill,
        styles.pointerEventsNone,
        !isShown && styles.opacity0,
      ]}
      testID={`${testID}-photo-steps`}>
      <View style={StyleSheet.absoluteFill}>
        <CoverImage photo={firstPhoto} onLoad={onLoad} />
      </View>
      {steps.map(item => (
        <Step
          key={item.step.id}
          item={item}
          replay={replay}
          joins={joins}
          onLoad={onLoad}
          testID={testID}
        />
      ))}
    </View>
  );
}

SessionPagePhotoSteps.displayName = 'SessionPagePhotoSteps';

export default SessionPagePhotoSteps;
export type {SessionPagePhotoStepsProps};
