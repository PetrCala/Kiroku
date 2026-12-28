import {useRef} from 'react';
import type {ScrollViewProps} from 'react-native';
import useReadyAfterScreenTransition from '@hooks/useReadyAfterScreenTransition';
import useSessionReplay from '@hooks/useSessionReplay';
import getPlatform from '@libs/getPlatform';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import CONST from '@src/CONST';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** Often enough to notice at once a scroll that began without a touch, as a mouse wheel's does. */
const SCROLL_EVENT_THROTTLE = 16;

type UseSessionPageReplayParams = {
  sessionId: DrinkingSessionId;

  /** Whose session it is: a friend, or the signed-in user on their own page */
  ownerID: UserID;

  /**
   * What the page's number block draws, once the page can show it: the
   * session is there, and so are its owner's preferences. `undefined` until
   * then, and on a page that plays nothing.
   */
  numbers: SessionNumbers | undefined;

  /**
   * Whether the page has the replay at all. Off on your own page when the
   * replay was off as it opened: the page is then the one it always was, and
   * nothing is started for an arrival nobody waits for.
   */
  isOn?: boolean;
};

type SessionPageReplay = {
  /** For the page's number block, on a photo or under the name */
  drive: SessionReplayDrive | undefined;

  /**
   * A tap on the number, while the night can be played on this device.
   * `undefined` otherwise, and the page then offers no tap.
   */
  onNumberPress: (() => void) | undefined;

  /**
   * For `onStartShouldSetResponderCapture` of a view around the page's
   * content. It looks at every touch as it begins and takes none of them.
   * `undefined` while the night can't be played: the view is then only a box.
   */
  onTouchStart: (() => boolean) | undefined;

  /** For the page's scroll view: a scroll ends a play */
  scrollProps: Pick<
    ScrollViewProps,
    'onScrollBeginDrag' | 'onScroll' | 'scrollEventThrottle'
  >;

  /** For `ScreenWrapper`: the navigator's word that the page is in */
  onEntryTransitionEnd: () => void;
};

/**
 * What a session page does for the session replay (docs/session-replay.md,
 * 4.6), the same on a friend's page and on your own: the night plays once the
 * page is in and has something to show, never on a spinner. A tap on the
 * number plays it again, and any other touch or a scroll ends a play where it
 * would have ended.
 *
 * One for each page instance. A page that shows another session has to be
 * another instance (`SessionSummaryScreen` keys them).
 */
function useSessionPageReplay({
  sessionId,
  ownerID,
  numbers,
  isOn = true,
}: UseSessionPageReplayParams): SessionPageReplay {
  const {isReady: didArrive, onEntryTransitionEnd} =
    useReadyAfterScreenTransition(isOn);
  const {drive, isPlaying, canReplay, replay, finish} = useSessionReplay({
    sessionId,
    ownerID,
    numbers,
    isReady: didArrive && !!numbers,
  });

  // Any touch puts the block at rest, from the page's first frame on: a play
  // ends where it would have ended, and one that was still waiting for the
  // page never starts behind whatever the touch opens. The touch that did so
  // doesn't also start the next play.
  const didTouchEndPlayRef = useRef(false);
  const onTouchStart = () => {
    didTouchEndPlayRef.current = isPlaying;
    finish();
    // Only looking: the touch goes on to whatever it landed on.
    return false;
  };
  const onNumberPress = () => {
    if (didTouchEndPlayRef.current) {
      return;
    }
    replay();
  };

  // A scroll puts the block at rest too. On a phone that is a drag, which a
  // touch began. A phone also scrolls a page by itself while it comes in
  // (insets, layout), and those must not end the play, so only a browser, where
  // a wheel or a key scrolls with no touch at all, listens to every scroll.
  const onScrollStart = isPlaying ? finish : undefined;
  const hearsEveryScroll = getPlatform() === CONST.PLATFORM.WEB;

  return {
    drive,
    onNumberPress: canReplay ? onNumberPress : undefined,
    onTouchStart: canReplay ? onTouchStart : undefined,
    scrollProps: {
      onScrollBeginDrag: onScrollStart,
      onScroll: hearsEveryScroll ? onScrollStart : undefined,
      scrollEventThrottle:
        hearsEveryScroll && isPlaying ? SCROLL_EVENT_THROTTLE : undefined,
    },
    onEntryTransitionEnd,
  };
}

export default useSessionPageReplay;
export type {SessionPageReplay, UseSessionPageReplayParams};
