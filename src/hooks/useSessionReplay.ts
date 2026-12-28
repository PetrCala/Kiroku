import isEqual from 'lodash/isEqual';
import {useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import {
  cancelAnimation,
  Easing,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFeedItemId} from '@libs/SessionFeed';
import type {SessionNumbers} from '@libs/SessionNumbers';
import {getSessionReplayTimeline} from '@libs/SessionReplay';
import type {
  SessionReplayDrive,
  SessionReplayTimeline,
} from '@libs/SessionReplay';
import {markSessionReplayPlayed} from '@userActions/SessionReplay';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useFeatureFlag from './useFeatureFlag';

type UseSessionReplayParams = {
  sessionId: DrinkingSessionId;

  /** Whose session it is */
  ownerID: UserID;

  /** What the page's number block draws. `undefined` while the page has no session. */
  numbers: SessionNumbers | undefined;

  /**
   * The page's word that the session and its owner's preferences are there and
   * the page has arrived. The clock starts then.
   */
  isReady: boolean;
};

type SessionReplay = {
  /**
   * What the number block draws a play from. There from the block's first
   * frame when the session is going to play by itself, and gone at rest.
   */
  drive: SessionReplayDrive | undefined;

  /** While the clock runs. Not yet while the page is arriving. */
  isPlaying: boolean;

  /**
   * Whether the night can be played on this device at all: the flag and the
   * switch are on, motion isn't reduced and there's something to play. The
   * page offers the tap on the number only then.
   */
  canReplay: boolean;

  /** Plays from empty on a page at rest. Does nothing otherwise. */
  replay: () => void;

  /** Ends a play in its end state at once. Does nothing without one. */
  finish: () => void;
};

/** One play of a night. */
type Play = {
  timeline: SessionReplayTimeline;

  /** The numbers it began with, and draws */
  numbers: SessionNumbers;
};

/** Whether two sets of numbers draw the same block, so a play of one holds for the other. */
function drawsTheSame(a: SessionNumbers, b: SessionNumbers): boolean {
  return (
    a === b ||
    (a.units === b.units &&
      a.isBlackout === b.isBlackout &&
      isEqual(a.drinkBlocks, b.drinkBlocks) &&
      isEqual(a.drinkCounts, b.drinkCounts))
  );
}

/**
 * The session replay for one session page (docs/session-replay.md): the page
 * arrives with its number block empty, and once it's ready the night plays on
 * it, once. It knows nothing about which page it's on, and a page that shows
 * another session has to be another instance of that page.
 *
 * Every reason not to play is here: the flag, the switch in Preferences,
 * reduced motion, a night with nothing to play, and for the play that starts
 * by itself a session that was played on this device before.
 *
 * Whether it plays is settled before the block first draws. While that still
 * hangs on something being read from storage the block stays empty, so a full
 * strip is never drawn before a play. Once the block has been drawn at rest it
 * never starts by itself.
 */
function useSessionReplay({
  sessionId,
  ownerID,
  numbers,
  isReady,
}: UseSessionReplayParams): SessionReplay {
  const isEnabled = useFeatureFlag('SESSION_REPLAY');
  const isReducedMotion = useReducedMotion();
  const userID = useSyncExternalStore(
    FeatureFlags.subscribe,
    FeatureFlags.getAccountID,
  );
  const [isAutoplayOn] = useOnyx(ONYXKEYS.SESSION_REPLAY_AUTOPLAY, {
    canBeMissing: true,
  });
  const [playedByUser] = useOnyx(ONYXKEYS.SESSION_REPLAY_PLAYED, {
    canBeMissing: true,
  });

  // Milliseconds since the play began. It stands at 0 until one does.
  const time = useSharedValue(0);
  const [play, setPlay] = useState<Play>();
  // Whether it's closed that the session plays by itself: it has, or the
  // block has been drawn at rest.
  const [isAutoplaySettled, setIsAutoplaySettled] = useState(false);

  const timeline = useMemo(
    () => (numbers ? getSessionReplayTimeline(numbers) : undefined),
    [numbers],
  );
  const canReplay =
    isEnabled && !isReducedMotion && isAutoplayOn !== false && !!timeline;
  const itemId = getFeedItemId(ownerID, sessionId);
  const wasPlayed = !!userID && playedByUser?.[userID]?.[itemId] !== undefined;
  // The switch and the list of played sessions come from storage. Until they
  // have, the switch counts as on and the session as not played, which keeps
  // the block empty and never shows a full strip that then empties.
  const mayAutoplay = !isAutoplaySettled && !play && canReplay && !wasPlayed;

  // A play keeps the numbers it began with. When they change under it, or it
  // may no longer play, it's over and the page rests on what is there now.
  const isOver =
    !!play && (!canReplay || !numbers || !drawsTheSame(play.numbers, numbers));
  const running = play && !isOver ? play : undefined;

  if (numbers && timeline && mayAutoplay && isReady) {
    setPlay({timeline, numbers});
    setIsAutoplaySettled(true);
  } else if (numbers && !mayAutoplay && !isAutoplaySettled) {
    setIsAutoplaySettled(true);
  } else if (isOver) {
    setPlay(undefined);
  }

  useEffect(() => {
    if (!play) {
      return undefined;
    }
    const land = () =>
      setPlay(current => (current === play ? undefined : current));
    const {duration} = play.timeline;
    time.set(
      withTiming(
        duration,
        // Even: easing belongs to what is drawn from the clock.
        {duration, easing: Easing.linear},
        // Also when something cut it short, so a play never stays open.
        () => {
          'worklet';

          scheduleOnRN(land);
        },
      ),
    );
    return () => cancelAnimation(time);
  }, [play, time]);

  // A session is marked when its play starts, whoever started it.
  useEffect(() => {
    if (!play || !userID) {
      return;
    }
    markSessionReplayPlayed(userID, itemId);
  }, [play, userID, itemId]);

  const shownTimeline =
    running?.timeline ?? (mayAutoplay ? timeline : undefined);
  const drive = useMemo(
    () => (shownTimeline ? {time, timeline: shownTimeline} : undefined),
    [time, shownTimeline],
  );

  const replay = () => {
    if (play || !isAutoplaySettled || !canReplay || !numbers || !timeline) {
      return;
    }
    // Back to empty before anything draws from the clock again.
    time.set(0);
    setPlay({timeline, numbers});
  };

  const finish = () => {
    if (!running) {
      return;
    }
    cancelAnimation(time);
    // The end of the clock is the block at rest, for whatever still draws
    // from it in this frame.
    time.set(running.timeline.duration);
    setPlay(undefined);
  };

  return {drive, isPlaying: !!running, canReplay, replay, finish};
}

export default useSessionReplay;
export type {SessionReplay, UseSessionReplayParams};
