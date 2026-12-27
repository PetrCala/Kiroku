import type {DrinkKey} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

/** Drinks logged together: one mark on the line and one step of the replay. */
type RecapLineGroup = {
  /** When the first of its drinks was logged */
  ts: Timestamp;

  /** The type of every drink in it, in the order they were logged */
  keys: DrinkKey[];
};

/** A drink the user added in the recap, at the rough time it was given. */
type RecapLineAdded = {
  id: string;
  key: DrinkKey;
  ts: Timestamp;

  /** Which stretch it was added to: an index in `stretches` */
  stretch: number;
};

/** A part of the night the recap asks about. */
type RecapStretch = {
  /** `gap` lies between two groups, `after` follows the last one */
  type: 'gap' | 'after';

  /** The last group before it: an index in `groups` */
  afterGroup: number;

  from: Timestamp;

  /** Where a gap ends. The stretch after the last drink is open. */
  to?: Timestamp;
};

/** An hour on the line, or between its end and now. */
type RecapHour = {
  ts: Timestamp;

  /** The hour in the session's timezone: "19" */
  label: string;
};

/** Everything the line of the evening shows. Times only; the layout turns them into points. */
type RecapLineModel = {
  from: Timestamp;
  to: Timestamp;

  /** The hours from `from` to `to`, both included */
  hours: RecapHour[];

  /** The hours after `to`, up to now. Only the opening shows them, sliding past. */
  hoursUntilNow: RecapHour[];

  groups: RecapLineGroup[];
  stretches: RecapStretch[];
  added: RecapLineAdded[];

  /** The group the night has got to. Later ones are dots. */
  reachedGroup: number;

  /** The first stretch whose added drinks are still ahead of the night: they're dots too */
  reachedStretch: number;

  /** Marks the reached group as the current one */
  hasCurrentGroup: boolean;

  /** The stretch being asked about */
  askedStretch?: number;

  /** When the night ends. Set from the last question on, and it shows the span and its cap. */
  end?: Timestamp;
};

/** The room the recap has, after safe areas. */
type RecapSize = {
  width: number;
  height: number;
};

export type {
  RecapHour,
  RecapLineAdded,
  RecapLineGroup,
  RecapLineModel,
  RecapSize,
  RecapStretch,
};
