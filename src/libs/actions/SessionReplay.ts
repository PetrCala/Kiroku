import Onyx from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FeedItemId, SessionReplayPlayed} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

let playedByUser: SessionReplayPlayed | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSION_REPLAY_PLAYED,
  callback: value => {
    playedByUser = value;
  },
});

// Read once so that a session page finds the switch at hand when it opens.
Onyx.connectWithoutView({
  key: ONYXKEYS.SESSION_REPLAY_AUTOPLAY,
  callback: () => {},
});

/**
 * Remember that a session's replay has started on this device, so that the
 * session opens settled from now on (docs/session-replay.md, 3). Stays on the
 * device. Past `PLAYED_LIMIT` the ones played longest ago are forgotten, and
 * would play once more.
 */
function markSessionReplayPlayed(
  userID: UserID,
  itemId: FeedItemId,
  now: number = Date.now(),
): void {
  const played = playedByUser?.[userID];
  if (played?.[itemId] !== undefined) {
    return;
  }

  const changes: Record<FeedItemId, number | null> = {[itemId]: now};
  const known = Object.entries(played ?? {});
  const excess = known.length + 1 - CONST.SESSION_REPLAY.PLAYED_LIMIT;
  if (excess > 0) {
    known
      .sort(([, a], [, b]) => a - b)
      .slice(0, excess)
      .forEach(([id]) => {
        changes[id] = null;
      });
  }
  Onyx.merge(ONYXKEYS.SESSION_REPLAY_PLAYED, {[userID]: changes});
}

/**
 * "Replay sessions when I open them", on this device only. It follows nobody
 * to another phone.
 */
function setSessionReplayAutoplay(isOn: boolean): void {
  Onyx.set(ONYXKEYS.SESSION_REPLAY_AUTOPLAY, isOn);
}

export {markSessionReplayPlayed, setSessionReplayAutoplay};
