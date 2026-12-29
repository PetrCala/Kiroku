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
  SessionReplayPhoto,
  SessionReplayTimeline,
} from '@libs/SessionReplay';
import {getNightReplayTimeline} from '@libs/SessionReplay/night';
import type {NightPhotoTime, SessionNight} from '@libs/SessionReplay/night';
import {markSessionReplayPlayed} from '@userActions/SessionReplay';
import CONST from '@src/CONST';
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
   * The session's timed night (docs/session-replay.md, 8), worked out from
   * the same `numbers`. With it the night plays in its own rhythm and has a
   * clock. Left out, it plays evenly.
   */
  night?: SessionNight;

  /**
   * The photos on the top of the page, oldest first, for a timed night's
   * play (docs/session-replay.md, 9): the ones added on the night step in
   * when the play gets to their time. They change nothing on a plain night.
   * One list for as long as they're the same photos: another one is another
   * timeline.
   */
  photos?: readonly NightPhotoTime[];

  /**
   * The page's word that the session and its owner's preferences are there and
   * the page has arrived. The clock starts then, once storage has been read.
   */
  isReady: boolean;
};

type SessionReplay = {
  /**
   * What the number block draws a play from. There from the block's first
   * frame when the session is going to play by itself, and kept from then on:
   * at rest its clock stands at the end, which draws the block at rest. A
   * session that opens settled has none until its night is played.
   */
  drive: SessionReplayDrive | undefined;

  /**
   * The photos on the night of the play a tap would start, or of the one that
   * runs, for as long as the night can be played (`canReplay`). They're there
   * without a drive too, so that a page that opens settled can have the images
   * up before the first tap: a play waits for none.
   */
  nightPhotos: SessionReplayPhoto[] | undefined;

  /**
   * While the block isn't at rest: empty and waiting, for the page to arrive
   * or for storage to be read, or filling. A touch or a scroll ends it.
   */
  isPlaying: boolean;

  /**
   * Whether the night can be played on this device at all: the flag and the
   * switch are on, motion isn't reduced and there's something to play. The
   * page offers the tap on the number only then.
   */
  canReplay: boolean;

  /** Plays from empty on a page at rest. Does nothing otherwise. */
  replay: () => void;

  /**
   * Puts the block at rest at once: a play ends in its end state, and one
   * that was still waiting never starts, and isn't remembered as played. Does
   * nothing on a page at rest.
   */
  finish: () => void;
};

/**
 * Where the clock of a block at rest stands: at or past the end of every play,
 * however long, so whatever draws from it draws the settled night.
 */
const REST = CONST.SESSION_REPLAY.PLAY_MAX;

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
 * Whether it plays is settled before it starts. The switch and the list of
 * played sessions come from storage, and until both are read the block stays
 * empty and no play begins. If they aren't read by the time a page gives up
 * waiting for its own arrival, the page opens settled. Empty and then full is
 * the worst that shows; full and then empty never does. Once the block has
 * been drawn at rest it never starts by itself.
 */
function useSessionReplay({
  sessionId,
  ownerID,
  numbers,
  night,
  photos,
  isReady,
}: UseSessionReplayParams): SessionReplay {
  const isEnabled = useFeatureFlag('SESSION_REPLAY');
  const isReducedMotion = useReducedMotion();
  const userID = useSyncExternalStore(
    FeatureFlags.subscribe,
    FeatureFlags.getAccountID,
  );
  const [isAutoplayOn, autoplayRead] = useOnyx(
    ONYXKEYS.SESSION_REPLAY_AUTOPLAY,
    {canBeMissing: true},
  );
  const [playedByUser, playedRead] = useOnyx(ONYXKEYS.SESSION_REPLAY_PLAYED, {
    canBeMissing: true,
  });
  // The switch, the list of played sessions, and whose list it is.
  const isDeviceRead =
    autoplayRead.status !== 'loading' &&
    playedRead.status !== 'loading' &&
    userID !== undefined;

  // Milliseconds since the play began. It stands at 0 until one does, and at
  // `REST` once the block rests.
  const time = useSharedValue(0);
  const [play, setPlay] = useState<Play>();
  // Whether it's closed that the session plays by itself: it has, or the
  // block has been put at rest.
  const [isSettled, setIsSettled] = useState(false);
  // Whether the block has been given a drive. It keeps it from then on.
  const [hasDrive, setHasDrive] = useState(false);
  const [didDeviceWaitRunOut, setDidDeviceWaitRunOut] = useState(false);

  const timeline = useMemo(() => {
    if (!numbers) {
      return undefined;
    }
    return night
      ? getNightReplayTimeline(numbers, night, photos)
      : getSessionReplayTimeline(numbers);
  }, [numbers, night, photos]);
  // Until the switch is read it counts as on, which keeps the block empty.
  const canReplay =
    isEnabled && !isReducedMotion && isAutoplayOn !== false && !!timeline;
  const itemId = getFeedItemId(ownerID, sessionId);
  const wasPlayed = !!userID && playedByUser?.[userID]?.[itemId] !== undefined;
  // The block is empty and a play may still start by itself.
  const isWaiting = !isSettled && !play && canReplay && !wasPlayed;

  // A play keeps the numbers it began with. When they change under it, or it
  // may no longer play, it's over and the page rests on what is there now.
  // On a timed night the times count too: a drink's time, or the night
  // being timed at all, change its rhythm and its clock (and "The night"
  // shows the new one), so the play ends when its timeline would be another.
  // So do its photos on the night: one more, one fewer, or another first.
  // A plain night's timeline is the same for the same numbers.
  const isOver =
    !!play &&
    (!canReplay ||
      !numbers ||
      !drawsTheSame(play.numbers, numbers) ||
      !isEqual(play.timeline, timeline));
  const running = play && !isOver ? play : undefined;

  if (numbers && timeline && isWaiting && isReady && isDeviceRead) {
    setPlay({timeline, numbers});
    setIsSettled(true);
  } else if (
    numbers &&
    !isSettled &&
    (!isWaiting || (didDeviceWaitRunOut && !isDeviceRead))
  ) {
    setIsSettled(true);
  } else if (isOver) {
    setPlay(undefined);
  }
  if (!hasDrive && (isWaiting || running)) {
    setHasDrive(true);
  }

  // How long the switch and the list may take to be read.
  useEffect(() => {
    if (!isEnabled || isDeviceRead) {
      return undefined;
    }
    const timeout = setTimeout(
      () => setDidDeviceWaitRunOut(true),
      CONST.SCREEN_TRANSITION_END_TIMEOUT,
    );
    return () => clearTimeout(timeout);
  }, [isEnabled, isDeviceRead]);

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

  // At rest the clock stands past the end of any play, so a block that keeps
  // its drive draws the settled night whatever its numbers become.
  const isAtRest = isSettled && !play;
  useEffect(() => {
    if (!isAtRest) {
      return;
    }
    time.set(REST);
  }, [isAtRest, time]);

  // A session is marked when its play starts, whoever started it.
  useEffect(() => {
    if (!play || !userID) {
      return;
    }
    markSessionReplayPlayed(userID, itemId);
  }, [play, userID, itemId]);

  const shownTimeline = running?.timeline ?? timeline;
  const isDriven = canReplay && (hasDrive || isWaiting || !!running);
  const drive = useMemo(
    () =>
      isDriven && shownTimeline ? {time, timeline: shownTimeline} : undefined,
    [isDriven, time, shownTimeline],
  );

  const replay = () => {
    if (play || !isSettled || !canReplay || !numbers || !timeline) {
      return;
    }
    // Back to empty before anything draws from the clock again.
    time.set(0);
    setPlay({timeline, numbers});
  };

  const finish = () => {
    if (running) {
      cancelAnimation(time);
      time.set(REST);
      setPlay(undefined);
      return;
    }
    if (isWaiting) {
      // It never began, so it isn't remembered as played.
      time.set(REST);
      setIsSettled(true);
    }
  };

  return {
    drive,
    nightPhotos: canReplay ? shownTimeline?.photos : undefined,
    isPlaying: !!running || isWaiting,
    canReplay,
    replay,
    finish,
  };
}

export default useSessionReplay;
export type {SessionReplay, UseSessionReplayParams};
