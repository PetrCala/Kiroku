import type {PlusAdId, PlusSurface} from '@libs/Plus/plan';
import type {Timestamp} from './OnyxCommon';

/** What happened to the ads in one place */
type PlusSurfaceHistory = {
  /** When one last came up */
  lastShownAt?: Timestamp;

  /** Which one that was */
  lastAd?: PlusAdId;

  /** When one was last closed or opened */
  lastAnsweredAt?: Timestamp;

  /** How many times in a row they were closed. Opening one starts it over */
  dismissals?: number;

  /** When they came up, for the last 30 days */
  shownAt?: Timestamp[];
};

/**
 * Our own ads on this device: when they came up and what was done with them.
 * Device level, like `TipJarPrompt`: it survives sign-out, so that signing out
 * and in again doesn't bring back an ad that was just closed.
 */
type PlusNudges = {
  /**
   * When the plan first looked for this. The first quiet week counts from here
   * when the account doesn't say when it was made
   */
  firstUsedAt?: Timestamp;

  /**
   * When a finished session was last closed. The page over Home waits for it,
   * see `isMomentWaiting` in `@libs/Plus/nudges`. The one thing here that's about
   * a person, so signing out takes it away
   */
  momentAt?: Timestamp;

  /** When each ad was last seen, wherever it was */
  adsSeen?: Partial<Record<PlusAdId, Timestamp>>;

  /** The history of each place */
  surfaces?: Partial<Record<PlusSurface, PlusSurfaceHistory>>;
};

export default PlusNudges;
export type {PlusSurfaceHistory};
