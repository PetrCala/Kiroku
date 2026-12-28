import type {
  PlusAdId,
  PlusFeature,
  PlusNudgeLevel,
  PlusSurface,
  PlusTreatment,
} from '@libs/Plus/plan';
import type {Timestamp} from './OnyxCommon';

/** Who a tester plays */
type PlusLabIdentity = 'free' | 'plus' | 'grace_period' | 'expired';

/**
 * How a purchase in the pretend store ends. With `other_account` it's owned
 * already, and restoring it says by whom
 */
type PlusLabOutcome =
  | 'success'
  | 'processing'
  | 'cancelled'
  | 'pending'
  | 'already_owned'
  | 'other_account'
  | 'unavailable'
  | 'error';

/** The pretend store */
type PlusLabStore = {
  /** Whether it stands in for the real one */
  isOn?: boolean;

  /** The price it shows, as the store would write it */
  price?: string;

  /** Days free at the start. None when it's 0 */
  trialDays?: number;

  /** How a purchase ends */
  outcome?: PlusLabOutcome;
};

/** An ad a tester asked to see */
type PlusLabNudge = {
  /** Where it shows */
  surface: PlusSurface;

  /** Which ad */
  ad: PlusAdId;

  /** When they asked, which tells one from the next */
  askedAt: Timestamp;
};

/**
 * What a tester set in the Plus lab (docs/premium.md, 9.3). An absent field
 * means "as it really is". Only test builds read it: go through
 * `getActiveLab` (`libs/Plus/lab`), never to the key itself.
 */
type PlusLab = {
  /** The plan on or off, whatever the flag says */
  plan?: 'on' | 'off';

  /** Who the tester plays */
  identity?: PlusLabIdentity;

  /** Which of the two balances */
  balance?: 'A' | 'B';

  /** How loud the ads are */
  level?: PlusNudgeLevel;

  /** The treatment of single features */
  treatments?: Partial<Record<PlusFeature, PlusTreatment>>;

  /** How many days later it's supposed to be */
  dayOffset?: number;

  /** The pretend store */
  store?: PlusLabStore;

  /** The ad to show whatever the rules say */
  nudge?: PlusLabNudge;
};

export default PlusLab;
export type {PlusLabIdentity, PlusLabNudge, PlusLabOutcome, PlusLabStore};
