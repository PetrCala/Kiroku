import type {NearbyCell} from '@libs/Nearby/cell';
import type {DrinkingSessionId} from '@src/types/onyx';

/** A square that has just been sent. Kept in memory, here and in the tabs. */
type SentPing = {
  /** The session it was sent for */
  sessionID: DrinkingSessionId;

  /** When it was sent (ms) */
  sentAt: number;

  /** The square */
  cell: NearbyCell;
};

type OtherTabs = {
  /** Tell the other open tabs that a square has been sent. */
  tellOtherTabs: (ping: SentPing) => void;

  /** Hear about the squares the other tabs send. Returns the unsubscribe. */
  onPingInOtherTab: (callback: (ping: SentPing) => void) => () => void;
};

export type {OtherTabs, SentPing};
