import {useFocusEffect} from '@react-navigation/native';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import getSessionFacts from '@libs/Plus/getSessionFacts';
import {
  getAds,
  getElapsed,
  isCardStillUp,
  rankAds,
  SAME_VISIT_MS,
  shouldShow,
} from '@libs/Plus/nudges';
import type {PlusAd} from '@libs/Plus/nudges';
import {PLUS_ADS} from '@libs/Plus/plan';
import type {PlusAdId, PlusSurface} from '@libs/Plus/plan';
import getPlusNow from '@libs/Plus/time';
import Visibility from '@libs/Visibility';
import * as PlusActions from '@userActions/Plus';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useGroupsEnabled from './useGroupsEnabled';
import {useIsLeavingLiveSession} from './useIsLeavingSession';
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
   * the same ad counts once. The feed says which ad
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

  /** It was closed or opened, so there won't be another */
  isClosed: boolean;

  ads: PlusAd[];
};

/**
 * How long Home has to be in front before a page opens over it: the screen that
 * closed has to be gone first.
 */
const PAGE_DELAY_MS = 400;

/** After that, how long the page may wait for what's still loading. */
const PAGE_WAIT_MS = 3000;

const isLiveSelector = (session: OnyxEntry<DrinkingSession>) =>
  !!session?.ongoing;

/**
 * An ad of our own for a place on Home, or `null` for nothing, which is nearly
 * always. The rules are in `@libs/Plus/nudges` and docs/premium.md, 4.
 *
 * `FULL_SCREEN` waits for a finished session's summary to close
 * (`armMoment`), like the tip jar's card. The other two are decided when Home
 * comes to the front, and then stay as they are until it does so again.
 *
 * Only for Home and what is on it: it goes by that screen's focus. With the
 * plan off, for somebody with Plus and during a session it doesn't listen to
 * the sessions at all.
 */
function useNudge(surface: PlusSurface): Nudge | null {
  const {auth} = useFirebase();
  const {isPlanOn, state, plan} = usePlus();
  const lab = usePlusLab();
  const dayOffset = lab?.dayOffset;
  const {isOffline} = useNetwork();
  const areGroupsOn = useGroupsEnabled();
  const {isModalOpen, isHomeAsking} = useNudgeCover();
  const isFullScreenUp = useSyncExternalStore(
    PlusActions.subscribeToFullScreen,
    PlusActions.getIsFullScreenUp,
  );
  const [isLive = false] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA, {
    selector: isLiveSelector,
    canBeMissing: true,
  });
  const isLeaving = useIsLeavingLiveSession();
  const isSessionLive = isLive && !isLeaving;
  const [history, historyMetadata] = useOnyx(ONYXKEYS.PLUS_NUDGES, {
    canBeMissing: true,
  });
  const isHistoryLoaded = historyMetadata.status !== 'loading';
  const [visit, setVisit] = useState<Visit | null>(null);

  // What rules every ad out without looking at a single session.
  const isPossible =
    isPlanOn &&
    state.isKnown &&
    !state.hasPlus &&
    !isSessionLive &&
    plan.nudges.level !== 'off' &&
    plan.nudges.surfaces[surface].is_on;
  const sessions = useCurrentUserDrinkingSessions(isPossible);
  const visitedAt = visit?.now;
  const facts = useMemo(
    () =>
      isPossible && sessions && visitedAt !== undefined
        ? getSessionFacts(sessions, visitedAt)
        : undefined,
    [isPossible, sessions, visitedAt],
  );

  useFocusEffect(
    useCallback(() => {
      if (!isPossible) {
        // A moment nobody could use is over all the same.
        if (surface === 'FULL_SCREEN') {
          PlusActions.consumeMoment();
        }
        return;
      }
      const timers: Array<ReturnType<typeof setTimeout>> = [];
      const startVisit = () => {
        const now = getPlusNow(dayOffset);
        setVisit(current =>
          current?.isUp && getElapsed(now, current.now) < SAME_VISIT_MS
            ? current
            : {now, isUp: false, isClosed: false, ads: []},
        );
      };

      if (surface === 'FULL_SCREEN') {
        timers.push(
          setTimeout(() => {
            if (!PlusActions.consumeMoment()) {
              return;
            }
            startVisit();
            timers.push(
              setTimeout(
                () => setVisit(current => (current?.isUp ? current : null)),
                PAGE_WAIT_MS,
              ),
            );
          }, PAGE_DELAY_MS),
        );
        return () => timers.forEach(clearTimeout);
      }

      if (surface === 'HOME_CARD' && PlusActions.isMomentWaiting()) {
        // The page goes first. With it up, the card on Home waits.
        timers.push(setTimeout(startVisit, 2 * PAGE_DELAY_MS));
      } else {
        startVisit();
      }
      const stopWatchingApp = Visibility.onVisibilityChange(() => {
        if (Visibility.isVisible()) {
          startVisit();
        }
      });
      return () => {
        timers.forEach(clearTimeout);
        stopWatchingApp();
      };
    }, [isPossible, dayOffset, surface]),
  );

  const isPageOverCard = surface === 'HOME_CARD' && isFullScreenUp;
  const last = history?.surfaces?.[surface];
  const isSameCard =
    !!visit && !!last && isCardStillUp(surface, last, visit.now, plan);
  // On a slow start the two can be decided at once. Then the page stays.
  if (isPageOverCard && visit?.isUp && !isSameCard) {
    setVisit({...visit, isUp: false, ads: []});
  }

  const isDue =
    !!visit &&
    !visit.isClosed &&
    !!facts &&
    isHistoryLoaded &&
    shouldShow(surface, {
      now: visit.now,
      isPlanOn,
      plan,
      hasPlus: state.isKnown ? state.hasPlus : undefined,
      isOffline,
      isSessionLive,
      lastDrinkAt: facts.lastDrinkAt,
      finishedSessionCount: facts.finishedSessionCount,
      firstUsedAt:
        getAccountCreatedAt(auth?.currentUser?.metadata?.creationTime) ??
        history?.firstUsedAt,
      // The card in the feed lies under whatever is open, not over it.
      isCovered:
        isHomeAsking ||
        (surface !== 'FEED_CARD' && isModalOpen) ||
        isPageOverCard,
      history: history ?? undefined,
      isUp: visit.isUp,
    }).isShown;

  // Choose the ads once, while rendering, so that seeing one doesn't put the
  // next in its place.
  if (isDue && !visit.isUp) {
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
      ads: lastAd ? [lastAd, ...ads.filter(ad => ad !== lastAd)] : ads,
    });
  }

  const forced = lab?.nudge?.surface === surface ? lab.nudge : undefined;
  const isShown = isDue && visit.isUp && visit.ads.length > 0;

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
