import {useState} from 'react';
import type {ReactNode} from 'react';
import {useAnimatedReaction} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import {
  getSessionReplayFrame,
  isSameSessionReplayFrame,
} from '@libs/SessionReplay';
import type {SessionReplayDrive, SessionReplayFrame} from '@libs/SessionReplay';

type SessionReplayNumbersProps = {
  replay: SessionReplayDrive;

  /** Draws the number row with what the play has reached */
  children: (frame: SessionReplayFrame) => ReactNode;
};

/**
 * The number and the drink counts of a block that has a drive
 * (docs/session-replay.md, 4.4). The clock's frame is worked out on the UI
 * thread, by the one function that says what a frame holds, and each time it
 * becomes another frame the row is drawn again with it. Text can't be changed
 * from the UI thread, so this is the one piece of a play that takes a render:
 * at most one for each block. It keeps no clock of its own.
 *
 * Its first frame is where the clock stands when it comes up, so a block that
 * comes up at rest is full from the start, as one that comes up for a play is
 * empty.
 */
function SessionReplayNumbers({replay, children}: SessionReplayNumbersProps) {
  const {time, timeline} = replay;
  // Asking the clock from here is for the first frame only. After it the
  // clock says by itself when the frame becomes another.
  const [frame, setFrame] = useState(() =>
    getSessionReplayFrame(time.get(), timeline),
  );
  const [frameTimeline, setFrameTimeline] = useState(timeline);

  // Another night under a block that stays is drawn as far as the night
  // before it was: an empty block stays empty, any other is at rest, since a
  // play ends when its night changes. The clock corrects it if it knows better.
  let shown = frame;
  if (frameTimeline !== timeline) {
    shown = getSessionReplayFrame(
      frame.landed === 0 ? 0 : timeline.duration,
      timeline,
    );
    setFrameTimeline(timeline);
    setFrame(shown);
  }

  useAnimatedReaction(
    () => getSessionReplayFrame(time.get(), timeline),
    (current, previous) => {
      if (previous && isSameSessionReplayFrame(current, previous)) {
        return;
      }
      scheduleOnRN(setFrame, current);
    },
  );

  return children(shown);
}

SessionReplayNumbers.displayName = 'SessionReplayNumbers';

export default SessionReplayNumbers;
export type {SessionReplayNumbersProps};
