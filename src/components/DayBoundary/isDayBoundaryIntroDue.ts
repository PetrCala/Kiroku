import {getChosenDayStartHour} from '@libs/DayBoundary';
import CONST from '@src/CONST';
import type {DayBoundaryIntroClosed, Modal, Preferences} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

type DayBoundaryIntroConditions = {
  /** The feature's flag */
  isEnabled: boolean;

  /** The signed-in user's preferences, or undefined while they're loading */
  preferences: Preferences | undefined;

  /**
   * Whether this launch's `app/open` has answered with the account. Until then
   * the user may have chosen on another device without this one knowing.
   */
  hasAccountLoaded: boolean;

  /** Whether Home is the screen in front */
  isHomeFocused: boolean;

  /** Whether Home shows the user's data, with at least one session in it */
  isHomeReady: boolean;

  isSessionOngoing: boolean;

  /** Whether the feed's own one-time screen comes first */
  isFeedIntroDue: boolean;

  /** What is up over the app, the start menu included */
  modal: Modal | undefined;

  /** Whether a photo is up full screen, which `modal` doesn't say */
  isPhotoOpen: boolean;

  /** When and how often it was closed on this device without a choice */
  closed: DayBoundaryIntroClosed | undefined;

  now: Timestamp;
};

/**
 * Whether less than `length` has passed since `since`. A time ahead of the clock
 * counts the same way, so a clock that was wrong can't keep this up for years.
 */
function isWithin(
  since: Timestamp | undefined,
  length: number,
  now: Timestamp,
): boolean {
  return since !== undefined && Math.abs(now - since) < length;
}

/**
 * Whether the popup about the start of the day may come up now
 * (docs/day-boundary.md). It asks somebody who hasn't chosen yet, once they have
 * a session to look at, and never in the way of something else.
 */
function isDayBoundaryIntroDue({
  isEnabled,
  preferences,
  hasAccountLoaded,
  isHomeFocused,
  isHomeReady,
  isSessionOngoing,
  isFeedIntroDue,
  modal,
  isPhotoOpen,
  closed,
  now,
}: DayBoundaryIntroConditions): boolean {
  const {MAX_CLOSES, REST_AFTER_CLOSE, REST_AFTER_FEED_INTRO} =
    CONST.DAY_BOUNDARY_INTRO;

  const isUnanswered =
    isEnabled &&
    hasAccountLoaded &&
    !!preferences &&
    getChosenDayStartHour(preferences) === undefined;
  const isHomeFree =
    isHomeFocused &&
    isHomeReady &&
    !isSessionOngoing &&
    !isFeedIntroDue &&
    !modal?.isVisible &&
    !modal?.willAlertModalBecomeVisible &&
    !isPhotoOpen;
  const isResting =
    isWithin(preferences?.feed_intro_seen_at, REST_AFTER_FEED_INTRO, now) ||
    isWithin(closed?.at, REST_AFTER_CLOSE, now) ||
    (closed?.count ?? 0) >= MAX_CLOSES;

  return isUnanswered && isHomeFree && !isResting;
}

export default isDayBoundaryIntroDue;
export type {DayBoundaryIntroConditions};
