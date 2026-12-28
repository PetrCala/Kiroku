import {useState} from 'react';
import type {ReactNode} from 'react';
import {useAnimatedReaction} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';
import {getLandedCount} from '@libs/SessionReplay';
import type {SessionReplayDrive, SessionReplayFrame} from '@libs/SessionReplay';

type SessionReplayNumbersProps = {
  replay: SessionReplayDrive;

  /** Draws the number row with what the play has reached */
  children: (frame: Pick<SessionReplayFrame, 'units' | 'counts'>) => ReactNode;
};

/**
 * The number and the drink counts during a session replay
 * (docs/session-replay.md, 4.4). The play's clock says on the UI thread how
 * many blocks have started to land, and each time that changes the row is
 * drawn again with that block's numbers. Text can't be changed from the UI
 * thread, so this is the one piece of a play that takes a render: at most one
 * for each block. It keeps no clock of its own.
 *
 * Mounted only during a play, so a card at rest pays nothing for it.
 */
function SessionReplayNumbers({replay, children}: SessionReplayNumbersProps) {
  const {time, timeline} = replay;
  const [landed, setLanded] = useState(0);

  useAnimatedReaction(
    () => getLandedCount(time.get(), timeline),
    (current, previous) => {
      if (current !== previous) {
        scheduleOnRN(setLanded, current);
      }
    },
  );

  // A count from an earlier play may still be here for one render.
  const step = timeline.steps.at(Math.min(landed, timeline.steps.length) - 1);
  if (landed === 0 || !step) {
    return children({
      units: 0,
      counts: (timeline.steps.at(0)?.counts ?? []).map(() => 0),
    });
  }
  return children({units: step.units, counts: step.counts});
}

SessionReplayNumbers.displayName = 'SessionReplayNumbers';

export default SessionReplayNumbers;
export type {SessionReplayNumbersProps};
