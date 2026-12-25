import {useIsFocused} from '@react-navigation/native';
import {useEffect, useState} from 'react';
import usePlus from '@hooks/usePlus';
import {
  getFrontRouteKey,
  getFrontScreen,
  subscribeToFrontRoute,
} from '@libs/Navigation/frontRoute';
import Navigation from '@libs/Navigation/Navigation';
import {isForSale, isLimitFeature} from '@libs/Plus/access';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {PlusSheetFeature} from './getPlusLimitTexts';

/**
 * After paying, the server may hear about it a moment later than the phone. For
 * this long, what somebody wanted still goes on by itself. Later it would come
 * out of nowhere.
 */
const GO_ON_WITHIN_MS = 30 * 1000;

/** How long what they wanted is kept at all, wherever they are. */
const WISH_MS = 10 * 60 * 1000;

/** What somebody wanted when they ran into the limit. */
type Wish<T> = {
  what: T;

  /** The limit they ran into, so it's known when there's room for more */
  limit: number;

  askedAt: number;

  /** The route they were on, by its key */
  origin: string | undefined;

  /** Still here, away at the plan's page, or back from it with Plus */
  stage: 'asked' | 'away' | 'back';
};

/** Whether they're neither where they asked nor on the plan's page. */
function isElsewhere(origin: string | undefined): boolean {
  const key = getFrontRouteKey();
  return (
    key !== undefined &&
    key !== origin &&
    getFrontScreen() !== SCREENS.SETTINGS.PLUS
  );
}

/** Does what they wanted. `what` tells which, on a screen with more than one */
type GoOn<T> = (what: T) => void;

/** The sheet's side of the gate, for `PlusLimitGate` */
type PlusLimitSheetState<T> = {
  feature: PlusSheetFeature;

  /** The limit it names. `undefined` until it was opened */
  limit: number | undefined;

  isVisible: boolean;

  /** What can go on now that there's room for it */
  granted: {what: T} | null;

  onClose: () => void;
  onSeePlus: () => void;

  /** What was granted goes on now */
  onGranted: () => void;
};

type UsePlusLimitSheet<T> = {
  /** How many there can be. `undefined` for something that isn't counted */
  limit: number | undefined;

  /**
   * Whether the app knows that this takes Plus. `count` is how many there are
   * now; leave it out for something that isn't counted
   */
  isBlocked: (count?: number) => boolean;

  /** Go on with it, or open the sheet if it takes Plus */
  ask: (what: T, count: number | undefined, goOn: GoOn<T>) => void;

  /**
   * Open the sheet because the server said no, with the limit it named. `false`
   * when there's nothing to sell here: then it's an error like any other
   */
  show: (what: T, limit?: number) => boolean;

  /** Hand it to a `PlusLimitGate` */
  sheet: PlusLimitSheetState<T>;
};

/**
 * The gate in front of something that takes Kiroku Plus past a limit
 * (docs/premium.md, 4 and 6). With the plan off, or before the app knows whether
 * they have Plus, everything goes through and the server has the last word. The
 * same goes for somebody who has just paid and whose Plus the server hasn't heard
 * of yet: nothing asks them to buy it again.
 *
 * What they wanted goes on by itself, once, when they come straight back from the
 * plan's page with Plus. Any other screen on the way, or ten minutes, and it's
 * forgotten.
 *
 * Render a `PlusLimitGate` with what comes back.
 *
 * Keep it out of everything that logs a drink (`PlusStaysOffLogging.test`).
 */
function usePlusLimitSheet<T = void>(
  feature: PlusSheetFeature,
): UsePlusLimitSheet<T> {
  const isFocused = useIsFocused();
  const {isPlanOn, hasPlus, state, plan, canUse, limitOf} = usePlus();
  const [isVisible, setIsVisible] = useState(false);
  // What the sheet says. It stays while the sheet slides away.
  const [shownLimit, setShownLimit] = useState<number>();
  const [wish, setWish] = useState<Wish<T> | null>(null);

  const isUsable = canUse(feature);
  // What the server allows, which may be behind what they've paid for.
  const serverLimit = isLimitFeature(feature) ? limitOf(feature) : undefined;
  const plusLimit = isLimitFeature(feature)
    ? plan.features[feature].plus
    : undefined;
  const limit = isPlanOn && hasPlus ? plusLimit : serverLimit;
  const isSold = isPlanOn && !hasPlus && isForSale(feature, plan);

  if (wish?.stage === 'asked' && !isFocused) {
    setWish({...wish, stage: 'away'});
  } else if (wish?.stage === 'away' && isFocused) {
    setWish(hasPlus ? {...wish, stage: 'back'} : null);
  } else if (wish?.stage === 'back' && !isFocused) {
    // They've been back and moved on to something else.
    setWish(null);
  }

  const askedAt = wish?.askedAt;
  useEffect(() => {
    if (askedAt === undefined) {
      return;
    }
    const timer = setTimeout(
      () => setWish(null),
      askedAt + WISH_MS - Date.now(),
    );
    return () => clearTimeout(timer);
  }, [askedAt]);

  const isAway = wish?.stage === 'away';
  const origin = wish?.origin;
  useEffect(() => {
    if (!isAway) {
      return;
    }
    const forgetElsewhere = () => {
      if (isElsewhere(origin)) {
        setWish(null);
      }
    };
    forgetElsewhere();
    return subscribeToFrontRoute(forgetElsewhere);
  }, [isAway, origin]);

  const isWaiting = wish?.stage === 'back';
  useEffect(() => {
    if (!isWaiting) {
      return;
    }
    const timer = setTimeout(() => setWish(null), GO_ON_WITHIN_MS);
    return () => clearTimeout(timer);
  }, [isWaiting]);

  const isBlocked = (count = 0) =>
    isSold &&
    state.isKnown &&
    (!isUsable || (limit !== undefined && count >= limit));

  const show = (what: T, refusedLimit?: number) => {
    if (!isSold) {
      return false;
    }
    const reached = refusedLimit ?? limit ?? 0;
    setWish({
      what,
      limit: reached,
      askedAt: Date.now(),
      origin: getFrontRouteKey(),
      stage: 'asked',
    });
    setShownLimit(reached);
    setIsVisible(true);
    return true;
  };

  const ask = (what: T, count: number | undefined, goOn: GoOn<T>) => {
    if (isBlocked(count)) {
      show(what);
      return;
    }
    setWish(null);
    goOn(what);
  };

  const close = () => {
    setWish(null);
    setIsVisible(false);
  };

  const seePlus = () => {
    setIsVisible(false);
    Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('limit_sheet'));
  };

  const hasRoom =
    isUsable && (serverLimit === undefined || serverLimit > (wish?.limit ?? 0));

  return {
    limit,
    isBlocked,
    ask,
    show,
    sheet: {
      feature,
      limit: shownLimit,
      isVisible,
      granted: wish && isWaiting && hasRoom ? wish : null,
      onClose: close,
      onSeePlus: seePlus,
      onGranted: () => setWish(null),
    },
  };
}

export default usePlusLimitSheet;
export type {PlusLimitSheetState, UsePlusLimitSheet};
