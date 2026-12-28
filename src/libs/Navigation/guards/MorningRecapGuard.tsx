import {useEffect, useState, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useHasReadOnyx from '@hooks/useHasReadOnyx';
import useHasSyncedSinceCameToFront from '@hooks/useHasSyncedSinceCameToFront';
import useIsAppVisible from '@hooks/useIsAppVisible';
import useMorningRecapEnabled from '@hooks/useMorningRecapEnabled';
import useRecapChance from '@hooks/useRecapChance';
import useRecapRival from '@hooks/useRecapRival';
import Log from '@libs/Log';
import {getRecapCandidate, getRecapNow} from '@libs/MorningRecap';
import type {RecapNow} from '@libs/MorningRecap';
import {
  getFrontScreen,
  getFrontSessionId,
  subscribeToFrontRoute,
} from '@libs/Navigation/frontRoute';
import Navigation from '@libs/Navigation/Navigation';
import * as RecapOpening from '@libs/RecapOpening';
import * as Modal from '@userActions/Modal';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {DrinkingSessionId} from '@src/types/onyx';
import {NAVIGATE_SETTLE_MS} from './OnboardingGuard';

const HOME = 'home';

const RECAP_KEYS = [ONYXKEYS.MORNING_RECAP_DRAFT, ONYXKEYS.MORNING_RECAP_DONE];

/** In front for a moment, until the navigator has mounted its first screen. */
const NAVIGATOR_NAMES: string[] = Object.values(NAVIGATORS);

/**
 * What's in front: `HOME`, the id of the session whose live screen it is, or
 * `null` for any other screen. `undefined` while that isn't known yet.
 */
function getPlace(): DrinkingSessionId | null | undefined {
  const name = getFrontScreen();
  if (!name || NAVIGATOR_NAMES.includes(name)) {
    return undefined;
  }
  if (name === SCREENS.HOME) {
    return HOME;
  }
  return name === SCREENS.DRINKING_SESSION.LIVE
    ? (getFrontSessionId() ?? null)
    : null;
}

/**
 * The session the recap would be for, going by what the device holds. A done
 * list or a draft that isn't read yet seems not to be there, so it waits for
 * them. It takes both copies of the session to make a night, so those two need
 * no such check.
 */
function useCandidateId(now: RecapNow): DrinkingSessionId | undefined {
  const stored = useCurrentUserDrinkingSessions();
  const [live] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA, {canBeMissing: true});
  const [draft] = useOnyx(ONYXKEYS.MORNING_RECAP_DRAFT, {canBeMissing: true});
  const [done] = useOnyx(ONYXKEYS.MORNING_RECAP_DONE, {canBeMissing: true});
  const isRead = useHasReadOnyx(RECAP_KEYS);
  return isRead
    ? getRecapCandidate({stored, live}, now, done, draft)?.id
    : undefined;
}

/**
 * The last look, at what isn't held in a component. Then it opens. A touch can
 * come between the last render and this, so the chance is asked for as well.
 */
function openRecap(): void {
  if (!Modal.areAllModalsHidden()) {
    RecapOpening.endChance('modal');
    return;
  }
  if (!RecapOpening.isInTime()) {
    RecapOpening.endChance('time');
    return;
  }
  if (RecapOpening.getChance() !== 'waiting') {
    return;
  }
  // First, or the screen's own arrival would count as something else in front.
  RecapOpening.markOpened();
  Log.info('[MorningRecapGuard] Opening the morning recap');
  Navigation.navigate(ROUTES.RECAP);
}

/**
 * Opens the recap once everything holds, and still does after a settle window
 * (`NAVIGATE_SETTLE_MS`). The window is there because an answer of the server
 * doesn't arrive in one piece. The note that it has answered can be there before
 * the sessions it brought, and the live copy of a session goes a moment after
 * the stored one says it was ended elsewhere.
 *
 * Only there while the chance lasts, one for each return. After the first touch
 * nothing here follows the sessions any more, so nothing renders with a drink.
 */
function RecapOpener() {
  const [now, setNow] = useState(getRecapNow);
  const place = useSyncExternalStore(subscribeToFrontRoute, getPlace);
  const [firstPlace, setFirstPlace] = useState(place);
  if (firstPlace === undefined && place !== undefined) {
    setFirstPlace(place);
  }
  const hasSynced = useHasSyncedSinceCameToFront();
  const isVisible = useIsAppVisible();
  const {rival, isRead} = useRecapRival(place === HOME);
  const candidateId = useCandidateId(now);

  // Also when they went from one of the two to the other. A screen reader or
  // the back button gets there without a touch.
  const hasLeft =
    place === null || (place !== undefined && place !== firstPlace);
  const end = hasLeft ? 'screen' : rival;
  useEffect(() => {
    if (!end) {
      return;
    }
    RecapOpening.endChance(end);
  }, [end]);

  const dueId =
    !end &&
    isRead &&
    hasSynced &&
    isVisible &&
    (place === HOME || place === candidateId)
      ? candidateId
      : undefined;

  const [settledId, setSettledId] = useState<DrinkingSessionId>();
  if (settledId && settledId !== dueId) {
    setSettledId(undefined);
  }
  useEffect(() => {
    if (!dueId) {
      return;
    }
    const timer = setTimeout(() => {
      // Both render this once more, so it's all worked out again, for the time
      // it is now.
      setNow(getRecapNow());
      setSettledId(dueId);
    }, NAVIGATE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [dueId]);

  const canOpen = !!dueId && settledId === dueId;
  useEffect(() => {
    if (!canOpen) {
      return;
    }
    openRecap();
  }, [canOpen]);

  return null;
}

/**
 * Opens the morning recap by itself (docs/morning-recap.md, 2), when the app
 * starts, when it comes back to the front, and on web when the page gets the
 * focus. At most once each time, never without an answer from the server since
 * then, and never over somebody who has begun to do something. Mounted next to
 * the other guards. Renders nothing.
 */
function MorningRecapGuard() {
  const isEnabled = useMorningRecapEnabled();
  const isWaiting = useRecapChance();
  return isEnabled && isWaiting ? <RecapOpener /> : null;
}

MorningRecapGuard.displayName = 'MorningRecapGuard';

export default MorningRecapGuard;
