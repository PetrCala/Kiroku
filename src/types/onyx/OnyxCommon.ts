import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type DeepValueOf from '@src/types/utils/DeepValueOf';

/** A pending action */
type PendingAction = ValueOf<typeof CONST.RED_BRICK_ROAD_PENDING_ACTION> | null;

/** Mapping of form fields with errors */
type ErrorFields<TKey extends string = string> = Record<
  TKey,
  Errors | null | undefined
>;

/** Mapping of form fields with error translation keys and variables */
type Errors = Record<string, string | null>;

/** A user ID, used as the main user identifier key across the application */
type UserID = string;

/** A list of user IDs */
type UserList = Record<UserID, boolean>;

/** An array of user IDs */
type UserArray = UserID[];

/** A way of measuring consumed alcohol */
type MeasureType = 'drinks' | 'units';

/** A base date string */
type DateString = typeof CONST.DATE.FNS_FORMAT_STRING;

/** A semantic versioning string */
type Semver = string;

/** A UNIX timestamp */
type Timestamp = number;

/** A unit of time, e.g. 'hour', 'minute',... */
type TimeUnit = DeepValueOf<typeof CONST.TIME_UNITS>;

export type {
  DateString,
  ErrorFields,
  Errors,
  MeasureType,
  PendingAction,
  Semver,
  Timestamp,
  TimeUnit,
  UserArray,
  UserID,
  UserList,
};
