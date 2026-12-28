import type {PlusNudges} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type {PlusSurfaceHistory} from '@src/types/onyx/PlusNudges';
import {isForSale} from './access';
import {PLUS_ADS, PLUS_DISMISSAL} from './plan';
import type {PlusAdId, PlusFeature, PlusSurface} from './plan';
import type {ResolvedPlan} from './resolvePlan';

/**
 * When our own ads show (docs/premium.md, 4). Pure decisions, for the hook
 * (`useNudge`), the lab and the tests. The numbers are in `plan.ts`.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const CAP_WINDOW = 30 * DAY;

/** Coming back this soon is the same visit, and the same ad is seen once in it. */
const SAME_VISIT_MS = HOUR;

/** How long a finished session waits for its page over Home. */
const MOMENT_MS = 3 * DAY;

/** One that ended longer ago than this doesn't get one. */
const MOMENT_SESSION_MS = DAY;

/** For how much of that a new card on Home lets the page go first. */
const PAGE_FIRST_MS = 2 * DAY;

/** For how long the card on Home takes the last "no" for an answer. */
const WITHOUT_PLUS_MS = 7 * DAY;

/** The ones that open, and so keep their distance from each other. */
const OPENING_SURFACES: readonly PlusSurface[] = ['HOME_CARD', 'FULL_SCREEN'];

/** An ad, with the feature it's about. */
type PlusAd = {id: PlusAdId; feature: PlusFeature};

/** Why an ad shows, or doesn't. */
type NudgeReason =
  // Yes
  | 'ok'
  /** It's up already, and nothing says it has to go. */
  | 'still_up'
  // Not for this person, or not at all
  | 'plan_off'
  /** Plus can't be bought in this app, so nothing sells it by itself. */
  | 'not_sold_here'
  | 'plus_unknown'
  | 'has_plus'
  /** `AD_FREE` is free right now, so nobody gets ads. */
  | 'ads_off'
  | 'level_off'
  | 'surface_off'
  // Not now
  | 'offline'
  | 'session_live'
  | 'after_drink'
  | 'first_days'
  | 'first_sessions'
  // Not yet, and not on top of something else
  | 'covered'
  | 'max_per_30_days'
  | 'cooldown'
  | 'between'
  /** The card on Home lets the page over Home go first. */
  | 'waits_for_page';

type NudgeDecision = {isShown: boolean; reason: NudgeReason};

type NudgeInput = {
  now: Timestamp;
  isPlanOn: boolean;
  plan: ResolvedPlan;

  /** Whether Plus can be bought in this app. Not on the web */
  isSoldHere: boolean;

  /** Whether they have Plus. `undefined` until the app knows */
  hasPlus: boolean | undefined;

  isOffline: boolean;

  /** A session is on, their own or a shared one */
  isSessionLive: boolean;

  /** The last drink, or the end of the last session if that's later */
  lastDrinkAt: Timestamp | undefined;

  finishedSessionCount: number;

  /** When the account was made, or when this device first saw it */
  firstUsedAt: Timestamp | undefined;

  /** Something else is in front, or waits for an answer on Home */
  isCovered: boolean;

  history: PlusNudges | undefined;

  /**
   * The ad is on screen already. Then neither its pace matters, nor what has
   * come up over it since, nor a connection that went away under it.
   */
  isUp?: boolean;
};

/**
 * The time since something. A moment more than a day ahead was written by a
 * clock that was wrong, and counts as long ago, or one wrong setting of the
 * date would keep the ads quiet for years.
 */
function getElapsed(now: Timestamp, at: Timestamp | undefined): number {
  if (at === undefined || at > now + DAY) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.max(0, now - at);
}

/**
 * Whether the server and the store said in the last week that this account
 * doesn't have Plus. As the app opens, that's all there is to go by.
 */
function wasWithoutPlus(
  history: PlusNudges | undefined,
  accountID: UserID | undefined,
  now: Timestamp,
): boolean {
  const last = history?.withoutPlus;
  return (
    !!accountID &&
    last?.accountID === accountID &&
    getElapsed(now, last.at) < WITHOUT_PLUS_MS
  );
}

/** Whether the last ad there was closed or opened since it came up. */
function isAnswered({
  lastShownAt,
  lastAnsweredAt,
}: PlusSurfaceHistory): boolean {
  return (
    lastShownAt === undefined ||
    (lastAnsweredAt !== undefined && lastAnsweredAt >= lastShownAt)
  );
}

/**
 * Whether the card on Home is still the one that came up before. It stays until
 * it's closed or opened, over an app start too, for as long as two ads have to
 * be apart. After that it would be a new one, and counts as one.
 */
function isCardStillUp(
  surface: PlusSurface,
  history: PlusSurfaceHistory,
  now: Timestamp,
  plan: ResolvedPlan,
): boolean {
  return (
    surface === 'HOME_CARD' &&
    !isAnswered(history) &&
    getElapsed(now, history.lastShownAt) <
      plan.nudges.quiet.between_hours * HOUR
  );
}

/**
 * How long a place stays quiet after an ad was closed there. Each one closed in
 * a row makes it half as long again. Opening one starts it over.
 */
function getCooldownMs(
  surface: PlusSurface,
  dismissals: number,
  plan: ResolvedPlan,
): number {
  const days = plan.nudges.surfaces[surface].cooldown_days;
  const stretched =
    days * PLUS_DISMISSAL.STRETCH ** Math.max(0, dismissals - 1);
  return Math.min(Math.max(PLUS_DISMISSAL.MAX_DAYS, days), stretched) * DAY;
}

/** What keeps an ad away whether or not it's up already. */
function getHardNo(
  surface: PlusSurface,
  input: NudgeInput,
): NudgeReason | undefined {
  const {now, plan, hasPlus} = input;
  const {level, quiet, surfaces} = plan.nudges;
  if (!input.isPlanOn) {
    return 'plan_off';
  }
  if (!input.isSoldHere) {
    return 'not_sold_here';
  }
  if (hasPlus === undefined) {
    return 'plus_unknown';
  }
  if (hasPlus) {
    return 'has_plus';
  }
  if (!isForSale('AD_FREE', plan)) {
    return 'ads_off';
  }
  if (level === 'off') {
    return 'level_off';
  }
  if (!surfaces[surface].is_on) {
    return 'surface_off';
  }
  if (input.isSessionLive) {
    return 'session_live';
  }
  if (getElapsed(now, input.lastDrinkAt) < quiet.after_drink_hours * HOUR) {
    return 'after_drink';
  }
  // Without a first use there's nothing to count from, so it's still the first
  // day.
  if (
    quiet.first_days > 0 &&
    (input.firstUsedAt === undefined ||
      getElapsed(now, input.firstUsedAt) < quiet.first_days * DAY)
  ) {
    return 'first_days';
  }
  if (input.finishedSessionCount < quiet.first_sessions) {
    return 'first_sessions';
  }
  return undefined;
}

/** What keeps the next one away: its own pace and the other ads. */
function getPaceNo(
  surface: PlusSurface,
  {now, plan, history}: NudgeInput,
): NudgeReason | undefined {
  const {quiet, surfaces} = plan.nudges;
  const own = history?.surfaces?.[surface] ?? {};
  const pace = surfaces[surface];

  if ('max_per_30_days' in pace) {
    const recent = (own.shownAt ?? []).filter(
      at => getElapsed(now, at) < CAP_WINDOW,
    );
    if (recent.length >= pace.max_per_30_days) {
      return 'max_per_30_days';
    }
  }

  // The page over Home counts from when it came up. The cards count from when
  // they were closed.
  const sinceLast = Math.min(
    getElapsed(now, own.lastAnsweredAt),
    surface === 'FULL_SCREEN'
      ? getElapsed(now, own.lastShownAt)
      : Number.POSITIVE_INFINITY,
  );
  if (sinceLast < getCooldownMs(surface, own.dismissals ?? 0, plan)) {
    return 'cooldown';
  }

  if (OPENING_SURFACES.includes(surface)) {
    const isTooSoon = OPENING_SURFACES.some(other => {
      const {lastShownAt, lastAnsweredAt} = history?.surfaces?.[other] ?? {};
      return (
        Math.min(
          getElapsed(now, lastShownAt),
          getElapsed(now, lastAnsweredAt),
        ) <
        quiet.between_hours * HOUR
      );
    });
    if (isTooSoon) {
      return 'between';
    }
  }
  return undefined;
}

/**
 * What to merge once the page of a finished session was closed. `undefined` for
 * a session that is a day old or more, which somebody reads or adds later, and
 * for one that was looked at before: the wait doesn't start over.
 */
function getMomentUpdate(
  history: PlusNudges | undefined,
  endedAt: Timestamp,
  now: Timestamp,
): PlusNudges | undefined {
  const sinceEnd = getElapsed(now, endedAt);
  if (
    sinceEnd >= MOMENT_SESSION_MS ||
    getElapsed(now, history?.momentAt) <= sinceEnd
  ) {
    return undefined;
  }
  return {momentAt: now};
}

/**
 * Whether a finished session still waits for its page over Home. Right after it
 * the quiet hours keep the page away, so it's kept until a better time comes,
 * for three days at most.
 */
function isMomentWaiting(
  history: PlusNudges | undefined,
  now: Timestamp,
): boolean {
  return getElapsed(now, history?.momentAt) < MOMENT_MS;
}

/**
 * Whether a "no" to the page ends the wait. One that passes in hours doesn't.
 * The page's own pace does: it's days until the next one, and by then this
 * session is old.
 */
function isMomentOver(reason: NudgeReason): boolean {
  return reason === 'cooldown' || reason === 'max_per_30_days';
}

/**
 * Whether the page over Home may still come for a session that finished in the
 * last two days. A new card on Home would keep it away for hours, so it waits.
 * No longer than that: somebody who only ever opens Home never gets the page.
 */
function isPageExpected(input: NudgeInput): boolean {
  const {now, plan, history} = input;
  if (
    !plan.nudges.surfaces.FULL_SCREEN.is_on ||
    getElapsed(now, history?.momentAt) >= PAGE_FIRST_MS
  ) {
    return false;
  }
  const no = getPaceNo('FULL_SCREEN', input);
  return !no || !isMomentOver(no);
}

/**
 * Whether an ad may show in a place right now, and why, or why not.
 * `FULL_SCREEN` needs a moment besides: see `isMomentWaiting`.
 */
function shouldShow(surface: PlusSurface, input: NudgeInput): NudgeDecision {
  const hardNo = getHardNo(surface, input);
  if (hardNo) {
    return {isShown: false, reason: hardNo};
  }
  if (input.isUp) {
    return {isShown: true, reason: 'still_up'};
  }
  if (input.isOffline) {
    return {isShown: false, reason: 'offline'};
  }
  // Before the card that was there already: it isn't on screen now, so it would
  // come up over whatever is.
  if (input.isCovered) {
    return {isShown: false, reason: 'covered'};
  }
  // Whoever added an older session has just logged something as well, however
  // long ago its last drink was.
  if (
    surface === 'FULL_SCREEN' &&
    getElapsed(input.now, input.history?.momentAt) <
      input.plan.nudges.quiet.after_drink_hours * HOUR
  ) {
    return {isShown: false, reason: 'after_drink'};
  }
  const own = input.history?.surfaces?.[surface] ?? {};
  if (isCardStillUp(surface, own, input.now, input.plan)) {
    return {isShown: true, reason: 'still_up'};
  }
  const no =
    getPaceNo(surface, input) ??
    (surface === 'HOME_CARD' && isPageExpected(input)
      ? 'waits_for_page'
      : undefined);
  return no ? {isShown: false, reason: no} : {isShown: true, reason: 'ok'};
}

/** The ads there are. `isFlagOn` answers for the ones that hang on a flag. */
function getAds(isFlagOn: (flag: 'GROUPS') => boolean): PlusAd[] {
  return (Object.keys(PLUS_ADS) as PlusAdId[]).flatMap(id => {
    const ad = PLUS_ADS[id];
    return 'flag' in ad && !isFlagOn(ad.flag)
      ? []
      : [{id, feature: ad.feature}];
  });
}

/**
 * The ads in the order they're due: the one seen the longest time ago first,
 * and before it the ones never seen. One about something nobody has to pay for
 * right now is left out.
 */
function rankAds(
  ads: PlusAd[],
  seen: PlusNudges['adsSeen'],
  plan: ResolvedPlan,
): PlusAd[] {
  const lastSeen = (ad: PlusAd) => seen?.[ad.id] ?? 0;
  return ads
    .filter(ad => isForSale(ad.feature, plan))
    .sort((a, b) => lastSeen(a) - lastSeen(b));
}

/**
 * Where the feed has room for an ad: each number is how many sessions are above
 * one. There's always a session below it as well.
 */
function feedAdPositions(sessionCount: number, plan: ResolvedPlan): number[] {
  const {is_on, first_after, every, max_in_list} =
    plan.nudges.surfaces.FEED_CARD;
  if (!is_on) {
    return [];
  }
  return Array.from(
    {length: max_in_list},
    (_, index) => first_after + index * every,
  ).filter(position => position < sessionCount);
}

/** What to merge into the history of one place. */
function patchSurface(
  surface: PlusSurface,
  patch: PlusSurfaceHistory,
): PlusNudges {
  return {surfaces: {[surface]: patch}};
}

/**
 * What to merge once an ad came up. `undefined` when it's the same one as
 * before, which isn't counted twice.
 */
function getShownUpdate(
  history: PlusNudges | undefined,
  surface: PlusSurface,
  ad: PlusAdId,
  now: Timestamp,
  plan: ResolvedPlan,
): PlusNudges | undefined {
  const own = history?.surfaces?.[surface] ?? {};
  const isSame =
    isCardStillUp(surface, own, now, plan) ||
    (!isAnswered(own) &&
      getElapsed(now, history?.adsSeen?.[ad]) < SAME_VISIT_MS);
  if (isSame) {
    return undefined;
  }
  return {
    adsSeen: {[ad]: now},
    ...patchSurface(surface, {
      lastShownAt: now,
      lastAd: ad,
      // The feed has no most-in-30-days, so there's nothing to count.
      ...(surface === 'FEED_CARD'
        ? {}
        : {
            shownAt: [
              ...(own.shownAt ?? []).filter(
                at => getElapsed(now, at) < CAP_WINDOW,
              ),
              now,
            ],
          }),
    }),
  };
}

/**
 * What to merge once an ad was closed. Closing the same one twice counts once.
 */
function getDismissedUpdate(
  history: PlusNudges | undefined,
  surface: PlusSurface,
  now: Timestamp,
): PlusNudges {
  const own = history?.surfaces?.[surface] ?? {};
  const dismissals = own.dismissals ?? 0;
  const isCounted = own.lastShownAt !== undefined && isAnswered(own);
  return patchSurface(surface, {
    lastAnsweredAt: now,
    dismissals: isCounted ? dismissals : dismissals + 1,
  });
}

/** What to merge once an ad was opened. Whoever looks isn't tired of them. */
function getOpenedUpdate(surface: PlusSurface, now: Timestamp): PlusNudges {
  return patchSurface(surface, {lastAnsweredAt: now, dismissals: 0});
}

export {
  SAME_VISIT_MS,
  feedAdPositions,
  getAds,
  getDismissedUpdate,
  getElapsed,
  getMomentUpdate,
  getOpenedUpdate,
  getShownUpdate,
  isCardStillUp,
  isMomentOver,
  isMomentWaiting,
  rankAds,
  shouldShow,
  wasWithoutPlus,
};
export type {NudgeDecision, NudgeInput, NudgeReason, PlusAd};
