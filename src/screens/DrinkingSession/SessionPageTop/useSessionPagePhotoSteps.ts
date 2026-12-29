import {useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';
// The type only: what the pager's own ScrollView hands out as its ref.
// eslint-disable-next-line no-restricted-imports
import type {ScrollView as RNScrollView} from 'react-native';
import {useAnimatedReaction, useSharedValue} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import type {FeedPhoto} from '@components/SessionFeed/useFeedPhotos';
import type {SessionReplayDrive, SessionReplayPhoto} from '@libs/SessionReplay';
import {
  getReplayPhotoJoins,
  getReplayRestPhoto,
  getReplayShownPhoto,
} from '@libs/SessionReplay/photos';
import type {ReplayPhotoJoins} from '@libs/SessionReplay/photos';

/** A photo that steps in during a play, with what the pager has of it. */
type PhotoStep = {
  step: SessionReplayPhoto;
  photo: FeedPhoto;
};

/** What the clock last said of the photos, on the JS thread. */
type PhotoStepReport = {
  /** How many plays began from empty since the top came up */
  play: number;

  /** Empty and waiting for the page, filling, or at rest */
  phase: 'waiting' | 'playing' | 'rest';

  /** The stepping photo the top shows. `undefined` is the first photo. */
  shownId: string | undefined;

  /** The one the play would rest on if it ended now. `undefined` is the first photo. */
  restId: string | undefined;
};

type UseSessionPagePhotoStepsParams = {
  replay: SessionReplayDrive | undefined;

  /** The photos on the night while there's no `replay` and it can be played */
  nightPhotos: SessionReplayPhoto[] | undefined;

  /** The photos of the pager, in its order */
  photos: FeedPhoto[];

  /** The pager's page, as its own scrolling last said */
  page: number;

  width: number;

  pagerRef: RefObject<RNScrollView | null>;
};

type SessionPagePhotoStepsState = {
  /**
   * The photos that step in during a play, in its order. Empty when none does.
   * They're known before the page has a play, for their images to load.
   */
  steps: PhotoStep[];

  /** Which of them are in the play, for drawing them from the clock */
  joins: SharedValue<ReplayPhotoJoins>;

  /**
   * Whether the play's photos cover the pager: from the empty block until the
   * play rests and the pager stands on the photo it rests on.
   */
  isCovered: boolean;

  /** The photo they show while they do: an index in `photos` */
  shownIndex: number;

  /** An image drawn over the pager has loaded, the first photo's among them */
  onCoverLoad: (photoId: string) => void;

  /** An image of the pager's own has loaded */
  onPagerLoad: (photoId: string) => void;

  /** For the photos' presses */
  onPressIn: () => void;
  onPressOut: () => void;

  /** For the pager: a finger has started to turn it */
  onDragBegin: () => void;
};

const NO_STEPS: PhotoStep[] = [];

/**
 * The photos of a timed night stepping in on the top of its page
 * (docs/session-replay.md, 9.2), on the pager's side.
 *
 * While a play is on, its photos cover the pager: the first photo, and over
 * it the ones that step in, faded in by the play's one clock
 * (`SessionPagePhotoSteps`). Under them the pager is sent ahead to the photo
 * the play is going to rest on. Any touch on the page ends a play as it
 * begins, so there's never a finger on the pager then. Once the play rests,
 * however it ended, the cover goes, and what it covered is the same photo in
 * the pager's own place: nothing moves and no view is replaced, and the touch
 * that ended the play has the right photo under it, for a tap and for a swipe.
 *
 * A photo joins only if it has loaded when its moment comes: over the pager,
 * in the pager, and the first photo under it. That is known here and the
 * moment on the UI thread, so what has loaded is put where the clock's side
 * can read it, and that side decides as the moment passes. No timer waits for
 * anything.
 *
 * What changes on the JS thread (the count, the dots, the photo a tap opens,
 * where the pager is sent) takes a render each time the clock's side says so,
 * a few in a play.
 */
function useSessionPagePhotoSteps({
  replay,
  nightPhotos,
  photos,
  page,
  width,
  pagerRef,
}: UseSessionPagePhotoStepsParams): SessionPagePhotoStepsState {
  const time = replay?.time;
  const timeline = replay?.timeline;
  const photosById = new Map(photos.map(photo => [photo.id, photo]));
  const steps =
    (timeline ? timeline.photos : nightPhotos)?.flatMap(step => {
      const photo = photosById.get(step.id);
      return step.steps && photo ? [{step, photo}] : [];
    }) ?? NO_STEPS;
  const hasSteps = steps.length > 0;
  const firstId = photos.at(0)?.id;

  const joins = useSharedValue<ReplayPhotoJoins>({});
  const loaded = useSharedValue<string[]>([]);
  const plays = useSharedValue(0);
  // Where the clock was last seen. The reaction's own memory of it goes when
  // the timeline becomes another, which is when a play is cut short.
  const seen = useSharedValue<number | null>(null);
  const reported = useSharedValue<PhotoStepReport | null>(null);
  const [report, setReport] = useState<PhotoStepReport>(() => {
    // What the clock's side is about to say, so that the first frame has it.
    const isOn = !!time && !!timeline && time.get() < timeline.duration;
    return {
      play: isOn ? 1 : 0,
      phase: isOn ? 'waiting' : 'rest',
      shownId: undefined,
      restId: undefined,
    };
  });
  // The last play whose photos have made way for the pager.
  const [clearedPlay, setClearedPlay] = useState(0);
  const [isHeld, setIsHeld] = useState(false);
  const coverLoads = useRef(new Set<string>());
  const pagerLoads = useRef(new Set<string>());
  const lastBegunPlay = useRef(0);

  useAnimatedReaction(
    () => time?.get(),
    now => {
      if (now === undefined || !timeline) {
        return;
      }
      const before = seen.get();
      seen.set(now);
      const lastJoins = joins.get();
      const nextJoins = getReplayPhotoJoins(
        now,
        before,
        timeline,
        loaded.get(),
        lastJoins,
      );
      if (nextJoins !== lastJoins) {
        joins.set(nextJoins);
      }
      const isOn = now < timeline.duration;
      if (isOn && (before === null || before >= timeline.duration)) {
        plays.set(plays.get() + 1);
      }
      const onPhase = now > 0 ? 'playing' : 'waiting';
      const next: PhotoStepReport = {
        play: plays.get(),
        phase: isOn ? onPhase : 'rest',
        shownId: getReplayShownPhoto(now, timeline, nextJoins),
        restId: getReplayRestPhoto(now, timeline, loaded.get(), nextJoins),
      };
      const last = reported.get();
      if (
        last !== null &&
        last.play === next.play &&
        last.phase === next.phase &&
        last.shownId === next.shownId &&
        last.restId === next.restId
      ) {
        return;
      }
      reported.set(next);
      scheduleOnRN(setReport, next);
    },
    [time, timeline],
  );

  const {play, phase, shownId, restId} = report;
  const isCovered = hasSteps && play !== clearedPlay;
  const indexOf = (photoId: string | undefined) =>
    photoId === undefined
      ? 0
      : Math.max(
          0,
          photos.findIndex(({id}) => id === photoId),
        );
  const shownIndex = indexOf(shownId);
  const restIndex = indexOf(restId);

  // Adjusted during render (React's pattern for state that follows other
  // state): from the frame the pager has the photo, it's the pager's again.
  if (isCovered && phase === 'rest' && page === restIndex) {
    setClearedPlay(play);
  }

  // The pager goes to the photo the play is going to rest on while the play
  // covers it. By the time it rests the pager is there. When it isn't, since
  // a photo came in a moment before a touch ended the play, the cover stays
  // until it is, and the pager doesn't move under the finger.
  useEffect(() => {
    if (!isCovered || phase === 'waiting' || isHeld || page === restIndex) {
      return;
    }
    pagerRef.current?.scrollTo({x: restIndex * width, animated: false});
  }, [isCovered, phase, isHeld, page, restIndex, width, pagerRef]);

  // A play where no photo steps in has nothing over the pager. It starts on
  // the first photo too, the one that settles in, and only its start moves the
  // pager.
  useEffect(() => {
    if (play === lastBegunPlay.current) {
      return;
    }
    lastBegunPlay.current = play;
    if (!hasSteps) {
      pagerRef.current?.scrollTo({x: 0, animated: false});
    }
  }, [play, hasSteps, pagerRef]);

  const tellLoaded = () => {
    const isFirstUp = firstId !== undefined && coverLoads.current.has(firstId);
    loaded.set(
      isFirstUp
        ? [...coverLoads.current].filter(id => pagerLoads.current.has(id))
        : [],
    );
  };

  return {
    steps,
    joins,
    isCovered,
    shownIndex,
    onCoverLoad: photoId => {
      coverLoads.current.add(photoId);
      tellLoaded();
    },
    onPagerLoad: photoId => {
      pagerLoads.current.add(photoId);
      tellLoaded();
    },
    onPressIn: () => setIsHeld(true),
    onPressOut: () => setIsHeld(false),
    // It has the pager from here on, wherever that is.
    onDragBegin: () => setClearedPlay(play),
  };
}

export default useSessionPagePhotoSteps;
export type {PhotoStep, SessionPagePhotoStepsState};
