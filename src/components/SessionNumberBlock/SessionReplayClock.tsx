import {useState} from 'react';
import type {ReactNode} from 'react';
import {useAnimatedReaction} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import {getSessionReplayClockStep} from '@libs/SessionReplay';
import type {SessionReplayDrive} from '@libs/SessionReplay';
import formatNightTime from '@libs/SessionReplay/clockText';

type SessionReplayClockProps = {
  replay: SessionReplayDrive;

  /**
   * Draws what stands where the duration sits: the clock, "21:35", or
   * `undefined` at rest, where the duration does.
   */
  children: (clockText: string | undefined) => ReactNode;
};

/**
 * A timed night's clock in the number block (docs/session-replay.md, 8.2).
 * It moves on in steps of the night's time, many more of them than there are
 * blocks, so it's drawn again by itself and the number row isn't: the row
 * still takes at most one render for each block (4.4). It works out the step
 * on the UI thread from the play's one clock and has itself drawn again when
 * the step changes. It keeps no clock of its own.
 *
 * Its first step is where the clock stands when it comes up. Another night
 * under it means the play it showed has ended, so it rests until the clock
 * says otherwise.
 */
function SessionReplayClock({replay, children}: SessionReplayClockProps) {
  const {time, timeline} = replay;
  // Asking the clock from here is for the first step only.
  const [clock, setClock] = useState(() =>
    getSessionReplayClockStep(time.get(), timeline),
  );
  const [clockTimeline, setClockTimeline] = useState(timeline);

  let shown = clock;
  if (clockTimeline !== timeline) {
    shown = undefined;
    setClockTimeline(timeline);
    setClock(undefined);
  }

  useAnimatedReaction(
    () => getSessionReplayClockStep(time.get(), timeline),
    (current, previous) => {
      if (current === previous) {
        return;
      }
      scheduleOnRN(setClock, current);
    },
  );

  const {night} = timeline;
  return children(
    shown === undefined || !night
      ? undefined
      : formatNightTime(shown, night.timezone),
  );
}

SessionReplayClock.displayName = 'SessionReplayClock';

export default SessionReplayClock;
export type {SessionReplayClockProps};
