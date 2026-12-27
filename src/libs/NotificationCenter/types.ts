import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {FeatureFlag} from '@libs/FeatureFlags';
import type {Route} from '@src/ROUTES';
import type {
  DrinkingSessionId,
  GroupList,
  NotificationRecord,
  NotificationType,
} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {Errors, PendingAction, UserID} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/** What a row's text may be built from, besides the record itself. */
type NotificationTextContext = {
  translate: LocaleContextProps['translate'];
  preferredLocale: Locale;
  /** The reader's own */
  timezone: SelectedTimezone | undefined;
  /** The hour the reader's day starts at (docs/day-boundary.md) */
  dayStartHour: DayStartHour;
  /**
   * The groups the reader is in (`groupList.groups`). A row about any other
   * group is hidden. Undefined until the list has loaded, and with groups off.
   */
  groups: GroupList['groups'] | undefined;
};

/** How one type of notification looks in the list and what a tap does. */
type NotificationDefinition = {
  /**
   * Whose photo and name the row shows: the person who did it, or Kiroku. A
   * person's row is hidden while they're blocked. If their profile can't be had
   * it says "Someone".
   */
  sender: 'actor' | 'kiroku';

  /**
   * It asks for an answer. The row then comes from the pending data the app
   * already holds (`useWaitingNotifications`), never from the record, which only
   * gives that row its place in the bell's number.
   */
  isWaiting?: boolean;

  /** The feature it belongs to. While the flag is off its records are ignored. */
  flag?: FeatureFlag;

  /**
   * The second line. Undefined when the record lacks what it takes to say it;
   * the row is hidden then. Not called for a waiting type.
   */
  getText: (
    record: NotificationRecord,
    context: NotificationTextContext,
  ) => string | undefined;

  /**
   * Where a tap goes. Without it, the record's own `path`; a row with neither
   * isn't pressable.
   */
  getRoute?: (record: NotificationRecord) => Route | undefined;

  /**
   * The user's own session that a tap opens, if it opens one. The row is only
   * pressable while the app holds that session: without it the summary would
   * show an empty one, with buttons to edit it.
   */
  getSessionID?: (record: NotificationRecord) => DrinkingSessionId | undefined;
};

/** One of the two buttons at the end of a waiting row. */
type WaitingNotificationAction = {
  onPress: () => void;

  /** What it does, for screen readers. The row adds who is asking. */
  accessibilityLabel: string;

  /** Whether this button is off while offline. Wins over the row's own. */
  needsNetwork?: boolean;
};

/**
 * One row under "Waiting for you": something pending that the user can answer
 * from the list. Built by a hook per type out of the app's own pending data, so
 * it's gone the moment it's answered anywhere.
 */
type WaitingNotification = {
  type: NotificationType;

  /**
   * `<type>:<subject id>`, what kiroku-api's emitter wrote as the record's
   * `key`. It's how the record behind this row is found, so the two must match.
   */
  key: string;

  /** Who is asking. Without one, or without a profile, the row is generic. */
  actorID?: UserID;

  /** The second line */
  text: string;

  /** Where a tap on the row goes */
  route?: Route;

  /** The yellow button */
  accept: WaitingNotificationAction & {text: string};

  /** The round close button */
  decline: WaitingNotificationAction;

  /**
   * Answering needs the server, so the buttons are off while offline. A button
   * can say otherwise for itself.
   */
  needsNetwork?: boolean;

  /** An answer is on its way: the row dims, as elsewhere in the app. */
  pendingAction?: PendingAction;

  /** The last answer failed. Shown under the row until dismissed. */
  errors?: Errors | null;
  onDismissErrors?: () => void;
};

export type {
  NotificationDefinition,
  NotificationTextContext,
  WaitingNotification,
  WaitingNotificationAction,
};
