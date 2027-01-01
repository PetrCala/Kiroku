import {useNavigation} from '@react-navigation/native';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import getSessionFacts from '@libs/Plus/getSessionFacts';
import * as HomeLook from '@libs/Plus/homeLook';
import {
  getAds,
  getElapsed,
  isCardStillUp,
  isMomentOver,
  isMomentWaiting,
  rankAds,
  SAME_VISIT_MS,
  shouldShow,
} from '@libs/Plus/nudges';
import type {PlusAd} from '@libs/Plus/nudges';
import {isSoldHere} from '@libs/Plus/ownStore';
import {PLUS_ADS} from '@libs/Plus/plan';
import type {PlusAdId, PlusSurface} from '@libs/Plus/plan';
import getPlusNow from '@libs/Plus/time';
import * as RecapOpening from '@libs/RecapOpening';
import Visibility from '@libs/Visibility';
import * as PlusActions from '@userActions/Plus';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import useGroupsEnabled from './useGroupsEnabled';
import useHomeLook, {useIsHomeHeld} from './useHomeLook';
import useKnownPlus from './useKnownPlus';
import useNetwork from './useNetwork';
import useNudgeCover from './useNudgeCover';
import usePlus from './usePlus';
import usePlusLab from './usePlusLab';

/** An ad to show now. */
type Nudge = {
  /** The one that's due */
  ad: PlusAd;

  /**
   * All of them, the one that's due first. For the feed, which has room for
   * more than one: `ads[index % ads.length]`, at `feedAdPositions`
   */
  ads: PlusAd[];

  /**
   * It's on screen. Call it from an effect with `onShown` as its dependency:
   * it's a new function when it's time to count again, and calling it twice for
   * the same ad counts once. The feed says which ad. The page over Home counts
   * once it's all the way up
   */
  onShown: (id?: PlusAdId) => void;

  /** They closed it. It goes at once */
  onDismiss: () => void;

  /** They tapped it. It goes at once; opening the plan is the caller's */
  onOpen: () => void;
};

/** One look at Home, from the moment it comes to the front. */
type Visit = {
  now: Timestamp;

  /** An ad is up. The same one stays for as long as the visit lasts */
  isUp: boolean;

  /**
   * It was closed or opened, or there was none to begin with, so there won't be
   * another
   */
  isClosed: boolean;

  /**
   * It began as the app came back, with Home on screen already, and the card may
   * still come: for `RETURN_WAIT_MS`
   */
  isWaiting?: boolean;

  /** The page is all the way up. Before that it isn't there yet for anybody */
  isInPlace?: boolean;

  ads: PlusAd[];
};

/**
 * How long Home has to be in front before a page opens over it: the screen that
 * closed has to be gone first.
 */
const PAGE_DELAY_MS = 400;

/**
 * After that, how long the page may wait for what's still loading. Later than
 * this it would come over somebody who has started to do something.
 */
const PAGE_WAIT_MS = 300;

const PAGE_WITHIN_MS = PAGE_DELAY_MS + PAGE_WAIT_MS;

/**
 * How long the card on Home may take to come once the app is back. Later than
 * this it would move the month under somebody who is looking at it.
 */
const RETURN_WAIT_MS = 300;

function startVisit(now: Timestamp): Visit {
  return {now, isUp: false, isClosed: false, ads: []};
}

/** The visit that starts now. An ad that has just been up goes on with its own. */
function getNextVisit(current: Visit | null, now: Timestamp): Visit {
  return current?.isUp && getElapsed(now, current.now) < SAME_VISIT_MS
    ? current
    : startVisit(now);
}

/** Nothing is up any more, and nothing comes up until the next visit. */
function endVisit(current: Visit): Visit {
  return {...current, isUp: false, isClosed: true, ads: []};
}

/** No ad has come up, so none does on this visit. */
function closeIfMissing(current: Visit | null): Visit | null {
  return current && !current.isUp && !current.isClosed
    ? endVisit(current)
    : current;
}

/**
 * An ad of our own for a place on Home, or `null` for nothing, which is nearly
 * always. The rules are in `@libs/Plus/nudges` and docs/premium.md, 4.
 *
 * `FULL_SCREEN` waits for a finished session (`armMoment`), and then for
 * somebody to come back to Home from another screen at a time when every rule
 * allows it. It opens right after that, or not on this return: never later, and
 * never once they've touched anything on Home. A touch while it's still coming up
 * takes it away. Then it hasn't been there, and the session waits for the next
 * return. A menu or a screen that opens takes it away whenever that is, and if it
 * was all the way up by then, it doesn't come back.
 *
 * `HOME_CARD` is there when Home comes to the front, as the app opens too, or
 * comes with the next time. It has the month below it, which mustn't move while
 * they look at it. When the app comes back after an hour or more, it may come in
 * the first moment, unless they've touched anything on Home by then. It makes way
 * for a question that Home gets to ask in the meantime.
 *
 * `FEED_CARD` is decided then as well, and again when the app comes back. Where
 * it may go without moving anything is up to the feed (`SessionFeedAds`).
 *
 * Only for Home and what is on it. It never listens to the sessions, the menus
 * or Home's focus itself: it goes by `@libs/Plus/homeLook`, which stands still
 * while nobody looks at Home. So a session starts, and drinks go into it,
 * without a single render here. An ad that was up stays where it is behind the
 * session's screen, for as long as Home keeps its content, and is gone as Home
 * comes back.
 */
function useNudge(surface: PlusSurface): Nudge | null {
  const {auth} = useFirebase();
  const {isPlanOn, state, plan} = usePlus();
  const lab = usePlusLab();
  const dayOffset = lab?.dayOffset;
  const canBuyHere = isSoldHere(lab);
  const {isOffline} = useNetwork();
  const areGroupsOn = useGroupsEnabled();
  const {isHomeAsking, isRead: isCoverRead} = useNudgeCover();
  const isFullScreenUp = useSyncExternalStore(
    PlusActions.subscribeToFullScreen,
    PlusActions.getIsFullScreenUp,
  );
  // One thing opens by itself on a return to the app, and the screen of a big
  // release goes first (docs/whats-new.md, 3).
  const isAfterWhatsNew = useSyncExternalStore(
    RecapOpening.subscribe,
    () => surface === 'FULL_SCREEN' && RecapOpening.hasWhatsNewOpened(),
  );
  const visitNo = useHomeLook(isPlanOn, look => look.visitNo);
  const isSessionLive = useHomeLook(isPlanOn, look => look.isSessionLive);
  const isLookRead = useHomeLook(isPlanOn, look => look.isRead);
  const isHeld = useIsHomeHeld();
  const [history, historyMetadata] = useOnyx(ONYXKEYS.PLUS_NUDGES, {
    canBeMissing: true,
  });
  const isHistoryLoaded = historyMetadata.status !== 'loading';
  // One that isn't read yet seems not to be there.
  const isRead = isHistoryLoaded && isCoverRead && isLookRead;
  const hasPlus = useKnownPlus(surface, {isPlanOn, state, history});
  // The first one on Home begins with the first frame, before anything has heard
  // that Home is in front.
  const navigation = useNavigation();
  const [visit, setVisit] = useState<Visit | null>(() =>
    surface === 'HOME_CARD' && isPlanOn && navigation.isFocused()
      ? startVisit(getPlusNow(dayOffset))
      : null,
  );

  // What rules every ad out without looking at a single session.
  const isPossible =
    isPlanOn &&
    canBuyHere &&
    hasPlus === false &&
    !isSessionLive &&
    plan.nudges.level !== 'off' &&
    plan.nudges.surfaces[surface].is_on;
  const sessions = useHomeLook(isPossible, look =>
    isPossible ? look.sessions : undefined,
  );
  const visitedAt = visit?.now;
  const hasMoment =
    visitedAt !== undefined && isMomentWaiting(history, visitedAt);
  // Without a finished session there's nothing to decide about the page.
  const isAsked = surface !== 'FULL_SCREEN' || hasMoment || !!visit?.isUp;
  const facts = useMemo(
    () =>
      isPossible && isAsked && sessions && visitedAt !== undefined
        ? getSessionFacts(sessions, visitedAt)
        : undefined,
    [isPossible, isAsked, sessions, visitedAt],
  );

  // Home came to the front. While rendering, so that the card is there before
  // anything is painted.
  const [begunVisitNo, setBegunVisitNo] = useState(
    surface === 'HOME_CARD' ? visitNo : 0,
  );
  const [wasPlanOn, setWasPlanOn] = useState(isPlanOn);
  if (isPlanOn !== wasPlanOn) {
    setWasPlanOn(isPlanOn);
  }
  const canBegin =
    (surface === 'HOME_CARD' && isPlanOn) ||
    (surface === 'FEED_CARD' && isPossible);
  if (canBegin && visitNo !== begunVisitNo) {
    setBegunVisitNo(visitNo);
    // With the plan off nobody listened, so by now they've been looking at Home
    // for a while. The card has missed that.
    if (surface !== 'HOME_CARD' || wasPlanOn) {
      setVisit(getNextVisit(visit, getPlusNow(dayOffset)));
    }
  }

  // The page comes a moment later.
  useEffect(() => {
    if (surface !== 'FULL_SCREEN' || !isPossible || visitNo === 0) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveUp = () => {
      clearTimeout(timer);
      setVisit(current => (current?.isInPlace ? endVisit(current) : null));
    };
    const leave = () => {
      if (!HomeLook.isHomeInFront()) {
        giveUp();
      }
    };
    timer = setTimeout(() => {
      if (!HomeLook.isBackOnHome(PAGE_WITHIN_MS)) {
        return;
      }
      const now = getPlusNow(dayOffset);
      setVisit(current => getNextVisit(current, now));
      timer = setTimeout(
        () => setVisit(current => (current?.isUp ? current : null)),
        PAGE_WAIT_MS,
      );
    }, PAGE_DELAY_MS);
    const stopListening = HomeLook.subscribeToHomeTouch(giveUp);
    const stopFollowing = HomeLook.subscribeToPlace(leave);
    return () => {
      stopListening();
      stopFollowing();
      giveUp();
    };
  }, [surface, isPossible, visitNo, dayOffset]);

  // The app comes back with Home on screen already. First the feed, then the
  // card on Home.
  useEffect(() => {
    if (surface !== 'FEED_CARD' || !isPossible) {
      return;
    }
    return Visibility.onVisibilityChange(() => {
      if (!Visibility.isVisible() || HomeLook.isHeld()) {
        return;
      }
      const now = getPlusNow(dayOffset);
      setVisit(current => getNextVisit(current, now));
    });
  }, [surface, isPossible, dayOffset]);
  useEffect(() => {
    if (surface !== 'HOME_CARD' || !isPlanOn) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let leftAt = Visibility.isVisible() ? undefined : getPlusNow(dayOffset);
    const giveUp = () => {
      if (timer === undefined) {
        return;
      }
      clearTimeout(timer);
      timer = undefined;
      setVisit(closeIfMissing);
    };
    const stopListening = HomeLook.subscribeToHomeTouch(giveUp);
    const stopWatching = Visibility.onVisibilityChange(() => {
      const now = getPlusNow(dayOffset);
      if (!Visibility.isVisible()) {
        leftAt = leftAt ?? now;
        return;
      }
      const isNewVisit =
        leftAt !== undefined && getElapsed(now, leftAt) >= SAME_VISIT_MS;
      leftAt = undefined;
      if (!isNewVisit || HomeLook.isHeld()) {
        return;
      }
      HomeLook.reopenHome();
      setVisit({...startVisit(now), isWaiting: true});
      timer = setTimeout(giveUp, RETURN_WAIT_MS);
    });
    return () => {
      stopListening();
      stopWatching();
      giveUp();
    };
  }, [surface, isPlanOn, dayOffset]);

  const isPageOverCard = surface === 'HOME_CARD' && isFullScreenUp;
  const last = history?.surfaces?.[surface];
  const isSameCard =
    !!visit && !!last && isCardStillUp(surface, last, visit.now, plan);
  // On a slow start the two can be decided at once. Then the page stays.
  if (isPageOverCard && visit?.isUp && !isSameCard) {
    setVisit({...visit, isUp: false, ads: []});
  }

  // It went for a session, or for a question that came in right above the card. If
  // that's called off or answered while they look at Home, the ad mustn't come
  // back and move what's under it.
  const isInTheWay = isSessionLive || (surface === 'HOME_CARD' && isHomeAsking);
  if (isInTheWay && visit?.isUp) {
    setVisit(endVisit(visit));
  }

  // Only one that may still come up minds what's open. The card in the feed lies
  // under it, not over it. The one on Home is decided while the screen in front
  // of it still slides away.
  const isUndecided = !!visit && !visit.isUp && !visit.isClosed;
  const isUnderModal = useHomeLook(
    isPlanOn && isUndecided,
    look =>
      (surface === 'FULL_SCREEN' && look.isModalOpen) ||
      (surface === 'HOME_CARD' && look.isMenuOpen),
  );

  const decision =
    visit && !visit.isClosed && facts && isRead
      ? shouldShow(surface, {
          now: visit.now,
          isPlanOn,
          plan,
          isSoldHere: canBuyHere,
          hasPlus,
          isOffline,
          isSessionLive,
          lastDrinkAt: facts.lastDrinkAt,
          finishedSessionCount: facts.finishedSessionCount,
          firstUsedAt:
            getAccountCreatedAt(auth?.currentUser?.metadata?.creationTime) ??
            history?.firstUsedAt,
          // What's known of the sessions is as old as the last look at Home. So
          // nothing new comes up until there's another one.
          isCovered:
            isHomeAsking ||
            isAfterWhatsNew ||
            isPageOverCard ||
            isUnderModal ||
            isHeld,
          history,
          isUp: visit.isUp,
        })
      : undefined;
  const isDue = !!decision?.isShown;

  // Choose the ads once, while rendering, so that seeing one doesn't put the
  // next in its place.
  if (visit && isDue && !visit.isUp) {
    const ads = rankAds(
      getAds(flag => flag === 'GROUPS' && areGroupsOn),
      history?.adsSeen,
      plan,
    );
    const lastAd = isSameCard
      ? ads.find(({id}) => id === last?.lastAd)
      : undefined;
    setVisit({
      ...visit,
      isUp: true,
      isWaiting: false,
      ads: lastAd ? [lastAd, ...ads.filter(ad => ad !== lastAd)] : ads,
    });
  }

  // Not there from the start, so not on this visit. What Onyx has in memory gets
  // here in between, before anything is painted.
  const isMissing =
    surface === 'HOME_CARD' &&
    !!visit &&
    !visit.isUp &&
    !visit.isClosed &&
    !visit.isWaiting;
  useEffect(() => {
    if (!isMissing) {
      return;
    }
    const timer = setTimeout(() => setVisit(closeIfMissing), 0);
    return () => clearTimeout(timer);
  }, [isMissing]);

  const forced = lab?.nudge?.surface === surface ? lab.nudge : undefined;
  const isShown = isDue && !!visit?.isUp && visit.ads.length > 0;

  // The quiet first week of an account that doesn't say when it was made.
  const isFirstUse = isPlanOn && isHistoryLoaded && !history?.firstUsedAt;
  useEffect(() => {
    if (!isFirstUse) {
      return;
    }
    PlusActions.recordFirstUse(getPlusNow());
  }, [isFirstUse]);

  useEffect(() => {
    if (surface !== 'FULL_SCREEN' || !isShown) {
      return;
    }
    PlusActions.setFullScreenUp(true);
    return () => PlusActions.setFullScreenUp(false);
  }, [surface, isShown]);

  // Used, three days old, or not in this week of ads. Otherwise it waits for the
  // next return.
  const isMomentSpent =
    surface === 'FULL_SCREEN' &&
    history?.momentAt !== undefined &&
    !!visit &&
    ((isShown && !!visit.isInPlace) ||
      !hasMoment ||
      (!!decision && isMomentOver(decision.reason)));
  useEffect(() => {
    if (!isMomentSpent) {
      return;
    }
    PlusActions.dropMoment();
  }, [isMomentSpent]);

  const dueAd = visit?.ads.at(0);
  const dueID = dueAd?.id;
  const onShown = useCallback(
    (id?: PlusAdId) => {
      const shownAd = id ?? dueID;
      if (forced || !shownAd || visitedAt === undefined) {
        return;
      }
      PlusActions.recordShown(surface, shownAd, {
        history: history ?? undefined,
        now: Math.max(visitedAt, getPlusNow(dayOffset)),
        plan,
      });
      setVisit(current =>
        current && surface === 'FULL_SCREEN' && !current.isInPlace
          ? {...current, isInPlace: true}
          : current,
      );
    },
    [forced, dueID, visitedAt, surface, history, dayOffset, plan],
  );
  const close = useCallback(() => {
    setVisit(current => current && {...current, isClosed: true});
  }, []);
  const onDismiss = useCallback(() => {
    if (forced) {
      PlusActions.PlusLab.clearNudge();
      return;
    }
    close();
    PlusActions.recordDismissed(
      surface,
      history ?? undefined,
      getPlusNow(dayOffset),
    );
  }, [forced, close, surface, history, dayOffset]);
  const onOpen = useCallback(() => {
    if (forced) {
      PlusActions.PlusLab.clearNudge();
      return;
    }
    close();
    PlusActions.recordOpened(surface, getPlusNow(dayOffset));
  }, [forced, close, surface, dayOffset]);

  if (forced) {
    const ad = {id: forced.ad, feature: PLUS_ADS[forced.ad].feature};
    return {ad, ads: [ad], onShown, onDismiss, onOpen};
  }
  if (!isShown || !dueAd) {
    return null;
  }
  return {ad: dueAd, ads: visit.ads, onShown, onDismiss, onOpen};
}

/** When the account was made, as Firebase says it. */
function getAccountCreatedAt(value: string | undefined): Timestamp | undefined {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? undefined : time;
}

export default useNudge;
export type {Nudge};
