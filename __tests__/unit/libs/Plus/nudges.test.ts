/* eslint-disable @typescript-eslint/naming-convention -- the ads and the overrides have the plan's names */

/**
 * When our own ads show, and why they don't: every rule of docs/premium.md 4.1,
 * 4.2 and 4.4, the choice of the ad (4.3), and where the feed has room for one.
 */
import {
  feedAdPositions,
  getAds,
  getDismissedUpdate,
  getMomentUpdate,
  getOpenedUpdate,
  getShownUpdate,
  isMomentOver,
  isMomentWaiting,
  rankAds,
  shouldShow,
  wasWithoutPlus,
} from '@libs/Plus/nudges';
import type {NudgeInput} from '@libs/Plus/nudges';
import type {PlusSurface} from '@libs/Plus/plan';
import resolvePlan from '@libs/Plus/resolvePlan';
import type {PlusNudges} from '@src/types/onyx';
import type {PlusSurfaceHistory} from '@src/types/onyx/PlusNudges';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 5, 15, 12).getTime();

const SURFACES: PlusSurface[] = ['HOME_CARD', 'FEED_CARD', 'FULL_SCREEN'];
const plan = resolvePlan(undefined, false);

/** Somebody without Plus on a calm afternoon, who has seen no ad yet. */
const CALM: NudgeInput = {
  now: NOW,
  isPlanOn: true,
  plan,
  isSoldHere: true,
  hasPlus: false,
  isOffline: false,
  isSessionLive: false,
  lastDrinkAt: NOW - 3 * DAY,
  finishedSessionCount: 12,
  firstUsedAt: NOW - 100 * DAY,
  isCovered: false,
  history: undefined,
};

const withHistory = (
  surface: PlusSurface,
  history: PlusSurfaceHistory,
): Partial<NudgeInput> => ({history: {surfaces: {[surface]: history}}});

const getReason = (surface: PlusSurface, change: Partial<NudgeInput>) =>
  shouldShow(surface, {...CALM, ...change}).reason;

/** Closed `ago` before now, right after it came up. */
const closed = (ago: number, dismissals = 1): PlusSurfaceHistory => ({
  lastShownAt: NOW - ago - 1000,
  lastAnsweredAt: NOW - ago,
  dismissals,
  shownAt: [NOW - ago - 1000],
});

describe.each(SURFACES)('%s', surface => {
  it('shows when nothing speaks against it', () => {
    expect(shouldShow(surface, CALM)).toEqual({isShown: true, reason: 'ok'});
  });

  it.each<[string, Partial<NudgeInput>, string]>([
    ['the plan is off', {isPlanOn: false}, 'plan_off'],
    ["Plus can't be bought here", {isSoldHere: false}, 'not_sold_here'],
    ["the app doesn't know yet", {hasPlus: undefined}, 'plus_unknown'],
    ['they have Plus', {hasPlus: true}, 'has_plus'],
    [
      'nobody gets ads right now',
      {plan: resolvePlan({features: {AD_FREE: {treatment: 'free'}}}, false)},
      'ads_off',
    ],
    [
      'the dial is off',
      {plan: resolvePlan({nudges: {level: 'off'}}, false)},
      'level_off',
    ],
    [
      'the place is off',
      {
        plan: resolvePlan(
          {nudges: {surfaces: {[surface]: {is_on: false}}}},
          false,
        ),
      },
      'surface_off',
    ],
    ['a session is live', {isSessionLive: true}, 'session_live'],
    [
      'the last drink was under 8 hours ago',
      {lastDrinkAt: NOW - 8 * HOUR + 1},
      'after_drink',
    ],
    [
      'they came a week ago or less',
      {firstUsedAt: NOW - 7 * DAY + 1},
      'first_days',
    ],
    [
      "it isn't known since when they are here",
      {firstUsedAt: undefined},
      'first_days',
    ],
    [
      'they have finished two sessions',
      {finishedSessionCount: 2},
      'first_sessions',
    ],
    ['the phone is offline', {isOffline: true}, 'offline'],
    ['something is on top', {isCovered: true}, 'covered'],
  ])("doesn't show when %s", (_name, change, reason) => {
    expect(shouldShow(surface, {...CALM, ...change})).toEqual({
      isShown: false,
      reason,
    });
  });

  it('shows from the hour, the day and the session on', () => {
    expect(
      getReason(surface, {
        lastDrinkAt: NOW - 8 * HOUR,
        firstUsedAt: NOW - 7 * DAY,
        finishedSessionCount: 3,
      }),
    ).toBe('ok');
    expect(getReason(surface, {lastDrinkAt: undefined})).toBe('ok');
  });

  it('keeps the quiet rules at every level', () => {
    const pushy = resolvePlan({nudges: {level: 'pushy'}}, false);
    expect(getReason(surface, {plan: pushy, lastDrinkAt: NOW - 7 * HOUR})).toBe(
      'after_drink',
    );
    expect(getReason(surface, {plan: pushy, finishedSessionCount: 1})).toBe(
      'first_sessions',
    );
  });

  it('takes a drink a little ahead for one just now', () => {
    expect(getReason(surface, {lastDrinkAt: NOW + HOUR})).toBe('after_drink');
    expect(getReason(surface, {lastDrinkAt: NOW + 3 * DAY})).toBe('ok');
  });

  it("isn't kept away for years by a clock that was wrong", () => {
    expect(getReason(surface, withHistory(surface, closed(-900 * DAY)))).toBe(
      'ok',
    );
  });

  it('stays while it is up, whatever its pace says', () => {
    const up = {isUp: true, isCovered: true, isOffline: true};
    expect(
      shouldShow(surface, {
        ...CALM,
        ...up,
        ...withHistory(surface, {lastShownAt: NOW, shownAt: [NOW]}),
      }),
    ).toEqual({isShown: true, reason: 'still_up'});
  });

  it('goes even then once they have Plus or a session starts', () => {
    expect(getReason(surface, {isUp: true, hasPlus: true})).toBe('has_plus');
    expect(getReason(surface, {isUp: true, isSessionLive: true})).toBe(
      'session_live',
    );
  });
});

describe('the quiet after closing one', () => {
  it.each<[PlusSurface, number]>([
    ['HOME_CARD', 4],
    ['FEED_CARD', 3],
    ['FULL_SCREEN', 10],
  ])('%s is quiet for %i days', (surface, days) => {
    const at = (ago: number) =>
      getReason(surface, withHistory(surface, closed(ago)));
    expect(at(days * DAY - 1)).toBe('cooldown');
    expect(at(days * DAY)).toBe('ok');
  });

  it.each([
    [1, 4],
    [2, 6],
    [3, 9],
    [4, 13.5],
    [5, 14],
    [12, 14],
  ])('grows by half each time: after %i it is %f days', (dismissals, days) => {
    const at = (ago: number) =>
      getReason('HOME_CARD', withHistory('HOME_CARD', closed(ago, dismissals)));
    expect(at(days * DAY - 1)).toBe('cooldown');
    expect(at(days * DAY)).toBe('ok');
  });

  it("never gets shorter than the plan's own days", () => {
    const slow = resolvePlan(
      {nudges: {surfaces: {HOME_CARD: {cooldown_days: 30}}}},
      false,
    );
    const at = (ago: number) =>
      getReason('HOME_CARD', {
        plan: slow,
        ...withHistory('HOME_CARD', closed(ago, 3)),
      });
    expect(at(30 * DAY - 1)).toBe('cooldown');
    expect(at(30 * DAY)).toBe('ok');
  });

  it('follows the dial', () => {
    const at = (level: string, ago: number) =>
      getReason('HOME_CARD', {
        plan: resolvePlan({nudges: {level}}, false),
        ...withHistory('HOME_CARD', closed(ago)),
      });
    expect(at('gentle', 8 * DAY - 1)).toBe('cooldown');
    expect(at('gentle', 8 * DAY)).toBe('ok');
    expect(at('pushy', 2 * DAY - 1)).toBe('cooldown');
    expect(at('pushy', 2 * DAY)).toBe('ok');
  });

  it('counts the page from when it came up, closed or not', () => {
    const at = (ago: number) =>
      getReason(
        'FULL_SCREEN',
        withHistory('FULL_SCREEN', {lastShownAt: NOW - ago}),
      );
    expect(at(10 * DAY - 1)).toBe('cooldown');
    expect(at(10 * DAY)).toBe('ok');
  });
});

describe('the most there can be in 30 days', () => {
  const shownOn = (days: number[]): PlusSurfaceHistory => ({
    shownAt: days.map(day => NOW - day * DAY),
  });

  it('is 6 cards on Home', () => {
    const at = (days: number[]) =>
      getReason('HOME_CARD', withHistory('HOME_CARD', shownOn(days)));
    expect(at([29, 25, 20, 15, 12, 10])).toBe('max_per_30_days');
    expect(at([30, 25, 20, 15, 12, 10])).toBe('ok');
  });

  it('is 2 pages', () => {
    const at = (days: number[]) =>
      getReason('FULL_SCREEN', withHistory('FULL_SCREEN', shownOn(days)));
    expect(at([29, 12])).toBe('max_per_30_days');
    expect(at([31, 12])).toBe('ok');
  });

  it("isn't counted for the feed", () => {
    expect(
      getReason(
        'FEED_CARD',
        withHistory('FEED_CARD', shownOn([9, 8, 7, 6, 5, 4, 3])),
      ),
    ).toBe('ok');
  });
});

describe('the distance between two that open', () => {
  it('is 20 hours between the card on Home and the page, both ways', () => {
    const at = (shown: PlusSurface, next: PlusSurface, ago: number) =>
      getReason(next, withHistory(shown, {lastShownAt: NOW - ago}));
    expect(at('HOME_CARD', 'FULL_SCREEN', 20 * HOUR - 1)).toBe('between');
    expect(at('HOME_CARD', 'FULL_SCREEN', 20 * HOUR)).toBe('ok');
    expect(at('FULL_SCREEN', 'HOME_CARD', 20 * HOUR - 1)).toBe('between');
    expect(at('FULL_SCREEN', 'HOME_CARD', 20 * HOUR)).toBe('ok');
  });

  it('counts from when the other one was closed, too', () => {
    expect(
      getReason(
        'FULL_SCREEN',
        withHistory('HOME_CARD', {
          lastShownAt: NOW - 30 * HOUR,
          lastAnsweredAt: NOW - 5 * HOUR,
        }),
      ),
    ).toBe('between');
  });

  it('leaves the feed out of it', () => {
    const recent = {lastShownAt: NOW - HOUR};
    expect(getReason('HOME_CARD', withHistory('FEED_CARD', recent))).toBe('ok');
    expect(getReason('FULL_SCREEN', withHistory('FEED_CARD', recent))).toBe(
      'ok',
    );
    expect(getReason('FEED_CARD', withHistory('HOME_CARD', recent))).toBe('ok');
  });
});

describe('the moment the page waits for', () => {
  it('lasts for three days after a finished session', () => {
    const at = (momentAt: number | undefined) =>
      isMomentWaiting({momentAt}, NOW);
    expect(at(NOW)).toBe(true);
    expect(at(NOW - 3 * DAY + 1)).toBe(true);
    expect(at(NOW - 3 * DAY)).toBe(false);
    expect(at(undefined)).toBe(false);
    expect(isMomentWaiting(undefined, NOW)).toBe(false);
  });

  it("isn't kept for years by a clock that was wrong", () => {
    expect(isMomentWaiting({momentAt: NOW + 900 * DAY}, NOW)).toBe(false);
  });

  it('comes only from a session that ended in the last 24 hours', () => {
    const after = (ago: number) => getMomentUpdate(undefined, NOW - ago, NOW);
    expect(after(0)).toEqual({momentAt: NOW});
    expect(after(DAY - 1)).toEqual({momentAt: NOW});
    expect(after(DAY)).toBeUndefined();
    expect(after(30 * DAY)).toBeUndefined();
  });

  it("doesn't start over when the same session is looked at again", () => {
    const ended = NOW - 10 * HOUR;
    const again = (momentAt: number) => getMomentUpdate({momentAt}, ended, NOW);
    expect(again(ended + HOUR)).toBeUndefined();
    expect(again(ended)).toBeUndefined();
    // That one was for the session before.
    expect(again(ended - 1)).toEqual({momentAt: NOW});
  });

  it('keeps the page away for the quiet hours as well, and only the page', () => {
    const at = (surface: PlusSurface, ago: number) =>
      getReason(surface, {history: {momentAt: NOW - ago}});
    expect(at('FULL_SCREEN', 0)).toBe('after_drink');
    expect(at('FULL_SCREEN', 8 * HOUR - 1)).toBe('after_drink');
    expect(at('FULL_SCREEN', 8 * HOUR)).toBe('ok');
    expect(at('FEED_CARD', 0)).toBe('ok');
  });

  it.each([
    'after_drink',
    'session_live',
    'covered',
    'offline',
    'between',
    'plus_unknown',
  ] as const)('outlasts a no that passes: %s', reason => {
    expect(isMomentOver(reason)).toBe(false);
  });

  it.each(['cooldown', 'max_per_30_days'] as const)(
    "ends with the page's own pace: %s",
    reason => {
      expect(isMomentOver(reason)).toBe(true);
    },
  );
});

describe('a new card on Home after a finished session', () => {
  const at = (
    ago: number,
    surfaces: PlusNudges['surfaces'] = {},
    change: Partial<NudgeInput> = {},
  ) =>
    shouldShow('HOME_CARD', {
      ...CALM,
      history: {momentAt: NOW - ago, surfaces},
      ...change,
    });

  it('lets the page go first for two days', () => {
    expect(at(DAY)).toEqual({isShown: false, reason: 'waits_for_page'});
    expect(at(2 * DAY - 1).reason).toBe('waits_for_page');
    expect(at(2 * DAY)).toEqual({isShown: true, reason: 'ok'});
  });

  it("doesn't wait for a page that is switched off", () => {
    const off = {nudges: {surfaces: {FULL_SCREEN: {is_on: false}}}};
    expect(at(DAY, {}, {plan: resolvePlan(off, false)}).reason).toBe('ok');
  });

  it.each<[string, PlusSurfaceHistory]>([
    ['one was up last week', {lastShownAt: NOW - 7 * DAY}],
    ['one was closed last week', closed(7 * DAY)],
    ['there were two this month', {shownAt: [NOW - 29 * DAY, NOW - 12 * DAY]}],
  ])("doesn't wait for a page that can't come: %s", (_name, page) => {
    expect(at(DAY, {FULL_SCREEN: page}).reason).toBe('ok');
  });

  it('stays when it is up already, or was an hour ago', () => {
    expect(at(DAY, {}, {isUp: true}).reason).toBe('still_up');
    expect(at(DAY, {HOME_CARD: {lastShownAt: NOW - HOUR}}).reason).toBe(
      'still_up',
    );
    // A day later it would be a new one.
    expect(at(DAY, {HOME_CARD: {lastShownAt: NOW - 21 * HOUR}}).reason).toBe(
      'waits_for_page',
    );
  });

  it('is the only one that waits', () => {
    const history = {momentAt: NOW - DAY};
    expect(getReason('FULL_SCREEN', {history})).toBe('ok');
    expect(getReason('FEED_CARD', {history})).toBe('ok');
  });
});

describe('the card on Home that nobody answered', () => {
  const at = (ago: number, change: Partial<NudgeInput> = {}) =>
    getReason('HOME_CARD', {
      ...withHistory('HOME_CARD', {
        lastShownAt: NOW - ago,
        shownAt: [NOW - ago],
      }),
      ...change,
    });

  it('is the same card for 20 hours, and a new one after that', () => {
    expect(at(HOUR)).toBe('still_up');
    expect(at(20 * HOUR - 1)).toBe('still_up');
    expect(at(20 * HOUR)).toBe('ok');
  });

  it('still keeps quiet after a drink and offline', () => {
    expect(at(HOUR, {lastDrinkAt: NOW - HOUR})).toBe('after_drink');
    expect(at(HOUR, {isOffline: true})).toBe('offline');
  });

  it("doesn't come back over something else, but stays under it", () => {
    expect(at(HOUR, {isCovered: true})).toBe('covered');
    expect(at(HOUR, {isCovered: true, isUp: true})).toBe('still_up');
  });
});

describe('the last word on who has Plus', () => {
  const said = (at: number, accountID = 'me') => ({
    withoutPlus: {accountID, at},
  });

  it.each<[string, PlusNudges | undefined, boolean]>([
    ['counts when it is new', said(NOW), true],
    ['counts for just under seven days', said(NOW - 7 * DAY + 1), true],
    ['is too old after seven days', said(NOW - 7 * DAY), false],
    ['says nothing of another account', said(NOW, 'somebody'), false],
    ["doesn't count from a wrong date", said(NOW + 2 * DAY), false],
    ['has to be there', {momentAt: NOW}, false],
    ['needs a history', undefined, false],
  ])('%s', (_name, history, isWithout) => {
    expect(wasWithoutPlus(history, 'me', NOW)).toBe(isWithout);
  });

  it("is nobody's before the account is known", () => {
    expect(wasWithoutPlus(said(NOW), undefined, NOW)).toBe(false);
  });
});

describe('the ads', () => {
  const ads = getAds(() => true);
  const ids = (list: Array<{id: string}>) => list.map(({id}) => id);

  it('come in the order of the table until one was seen', () => {
    expect(ids(rankAds(ads, undefined, plan))).toEqual([
      'ad_free',
      'palette',
      'spritz',
      'coin',
      'crews',
      'photos',
    ]);
  });

  it('go on with the one seen the longest time ago', () => {
    const seen = {
      ad_free: NOW - DAY,
      palette: NOW - 5 * DAY,
      spritz: NOW - 2 * DAY,
      coin: NOW - 9 * DAY,
      crews: NOW - 3 * DAY,
      photos: NOW - 4 * DAY,
    };
    expect(ids(rankAds(ads, seen, plan))).toEqual([
      'coin',
      'palette',
      'photos',
      'crews',
      'spritz',
      'ad_free',
    ]);
    expect(
      ids(rankAds(ads, {...seen, crews: undefined}, plan)).slice(0, 2),
    ).toEqual(['crews', 'coin']);
  });

  it('leave out the crews where there are none', () => {
    expect(ids(getAds(() => false))).not.toContain('crews');
  });

  it('leave out what nobody has to pay for right now', () => {
    const free = resolvePlan(
      {
        features: {
          CUSTOM_PALETTE: {treatment: 'free'},
          SESSION_PHOTOS: {treatment: 'free'},
        },
      },
      false,
    );
    expect(ids(rankAds(ads, undefined, free))).toEqual([
      'ad_free',
      'spritz',
      'coin',
      'crews',
    ]);
    expect(rankAds([], undefined, plan)).toEqual([]);
  });
});

describe('feedAdPositions', () => {
  it('has room after the 4th session, then after 12 more, twice at most', () => {
    expect(feedAdPositions(0, plan)).toEqual([]);
    expect(feedAdPositions(4, plan)).toEqual([]);
    expect(feedAdPositions(5, plan)).toEqual([4]);
    expect(feedAdPositions(16, plan)).toEqual([4]);
    expect(feedAdPositions(17, plan)).toEqual([4, 16]);
    expect(feedAdPositions(200, plan)).toEqual([4, 16]);
  });

  it('follows the dial', () => {
    const at = (level: string) =>
      feedAdPositions(200, resolvePlan({nudges: {level}}, false));
    expect(at('pushy')).toEqual([4, 10]);
    expect(at('gentle')).toEqual([4, 28]);
    expect(at('off')).toEqual([]);
  });
});

describe('what is remembered', () => {
  const shown = (history: PlusNudges | undefined, surface: PlusSurface) =>
    getShownUpdate(history, surface, 'coin', NOW, plan);

  it('is when one came up, where and which', () => {
    expect(shown(undefined, 'HOME_CARD')).toEqual({
      adsSeen: {coin: NOW},
      surfaces: {
        HOME_CARD: {lastShownAt: NOW, lastAd: 'coin', shownAt: [NOW]},
      },
    });
  });

  it('is only the last 30 days of them, and none for the feed', () => {
    const history: PlusNudges = {
      surfaces: {
        FULL_SCREEN: {
          ...closed(12 * DAY),
          shownAt: [NOW - 31 * DAY, NOW - 12 * DAY],
        },
      },
    };
    expect(
      shown(history, 'FULL_SCREEN')?.surfaces?.FULL_SCREEN?.shownAt,
    ).toEqual([NOW - 12 * DAY, NOW]);
    expect(
      shown(undefined, 'FEED_CARD')?.surfaces?.FEED_CARD,
    ).not.toHaveProperty('shownAt');
  });

  it.each(SURFACES)('is one %s, however often it says it came up', surface => {
    const history: PlusNudges = {
      adsSeen: {coin: NOW - 60_000},
      surfaces: {[surface]: {lastShownAt: NOW - 60_000}},
    };
    expect(shown(history, surface)).toBeUndefined();
  });

  it('is a new card once the last one was answered', () => {
    const history = {surfaces: {HOME_CARD: closed(5 * DAY)}};
    expect(shown(history, 'HOME_CARD')).toBeDefined();
  });

  it('is how many were closed in a row, each once', () => {
    const history: PlusNudges = {
      surfaces: {HOME_CARD: {lastShownAt: NOW - HOUR, dismissals: 2}},
    };
    expect(getDismissedUpdate(history, 'HOME_CARD', NOW)).toEqual({
      surfaces: {HOME_CARD: {lastAnsweredAt: NOW, dismissals: 3}},
    });
    const answered = {surfaces: {HOME_CARD: closed(HOUR, 3)}};
    expect(
      getDismissedUpdate(answered, 'HOME_CARD', NOW).surfaces?.HOME_CARD
        ?.dismissals,
    ).toBe(3);
  });

  it('starts over when one was opened', () => {
    expect(getOpenedUpdate('HOME_CARD', NOW)).toEqual({
      surfaces: {HOME_CARD: {lastAnsweredAt: NOW, dismissals: 0}},
    });
  });
});
