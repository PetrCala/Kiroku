/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * An ad on Home (`useNudge`), against real Onyx. The rules themselves are in
 * libs/Plus/nudges.test.ts; this is how they are fed: that nobody hears about
 * sessions while there's nothing to decide, that one ad stays put for a visit
 * and is counted once, and that the page and the card don't meet.
 */
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import Onyx from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import HomeTouchArea from '@components/PlusAds/HomeTouchArea';
import {PressableWithoutFeedback} from '@components/Pressable';
import useHomePlace from '@hooks/useHomePlace';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useNudge from '@hooks/useNudge';
import * as FeatureFlags from '@libs/FeatureFlags';
import getPlatform from '@libs/getPlatform';
import * as HomeLook from '@libs/Plus/homeLook';
import type {PlusSurface} from '@libs/Plus/plan';
import * as RecapOpening from '@libs/RecapOpening';
import * as PlusActions from '@userActions/Plus';
import * as Subscriptions from '@userActions/Subscriptions';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  PlusNudges,
  SharedSession,
  UserPrivateData,
} from '@src/types/onyx';
import type SessionOpRejection from '@src/types/onyx/SessionOpRejection';
import {leaveAppAndComeBack} from '../../utils/appTrips';
import SCREEN_READERS from '../../utils/screenReaders';

const ME = 'account-a';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 5, 15, 12).getTime();

// Asked for while the app's modules load, so it needs an answer from the start.
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));

const mockAuth = {
  currentUser: {
    uid: 'account-a',
    metadata: {creationTime: undefined as string | undefined},
  },
};
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));

// Home's focus, which each test moves by hand.
const mockFocus = {
  isFocused: true,
  listeners: new Set<() => void>(),
};
jest.mock('@react-navigation/native', () => {
  const navigation = {
    isFocused: () => mockFocus.isFocused,
    addListener: (_event: string, listener: () => void) => {
      mockFocus.listeners.add(listener);
      return () => mockFocus.listeners.delete(listener);
    },
  };
  return {__esModule: true, useNavigation: () => navigation};
});
// The app going to the background and back.
const mockVisibilityListeners = new Set<() => void>();
const mockApp = {isVisible: true};
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => mockApp.isVisible,
    hasFocus: () => true,
    onVisibilityChange: (listener: () => void) => {
      mockVisibilityListeners.add(listener);
      return () => mockVisibilityListeners.delete(listener);
    },
  },
}));
// The phone's own, and a pressable asks for it.
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
const mockNetwork = {isOffline: false};
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => mockNetwork,
}));
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

function setFocus(isFocused: boolean): void {
  act(() => {
    mockFocus.isFocused = isFocused;
    mockFocus.listeners.forEach(listener => listener());
  });
}

function setAppVisible(isVisible: boolean): void {
  act(() => {
    mockApp.isVisible = isVisible;
    mockVisibilityListeners.forEach(listener => listener());
  });
}

/** Moves the clock and lets every timer due by then run. */
const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

/** A change in Onyx, all the way through. */
async function change(update: () => unknown): Promise<void> {
  // Not awaited: Onyx needs a timer to finish, and the clock stands still.
  act(() => {
    update();
  });
  await pass(0);
  await pass(0);
}

/** To the background and back again, with Home on screen all along. */
async function leaveAppFor(ms: number): Promise<void> {
  setAppVisible(false);
  await pass(ms);
  setAppVisible(true);
}

const finished = (id: string, ago: number): DrinkingSession => ({
  id,
  type: CONST.SESSION.TYPES.LIVE,
  start_time: NOW - ago - 4 * HOUR,
  end_time: NOW - ago,
  ongoing: false,
});

const SESSIONS = Object.fromEntries(
  [3, 9, 15, 22].map(days => [`s${days}`, finished(`s${days}`, days * DAY)]),
);

/** The friends' session was over when this drink got there. */
const LATE_DRINK_REFUSAL: SessionOpRejection = {
  sessionId: 'party',
  type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
  status: 422,
  message: 'outside the window',
  late_drinks: {
    entry: {
      ts: NOW - 3 * DAY,
      key: CONST.DRINKS.KEYS.BEER,
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    },
  },
  at: NOW,
};

const getConfig = (flags: Record<string, boolean>, plus_plan?: unknown) => ({
  app_settings: {},
  maintenance: {maintenance_mode: false},
  feature_flags: flags,
  plus_plan,
});

const setFlags = (flags: Record<string, boolean>, plus_plan?: unknown) =>
  change(() => Onyx.set(ONYXKEYS.CONFIG, getConfig(flags, plus_plan)));

const RECAP_FLAGS = {
  KIROKU_PLUS: true,
  MORNING_RECAP: true,
  SESSION_OPS: true,
};
const RECAP_ENDED = {
  sessionId: 's3',
  end_time: NOW - 9 * HOUR,
  isAbout: true,
  saved_at: NOW,
};

let history: PlusNudges | undefined;

/** On Home, which says when it's in front. */
const renderOnHome = <TResult,>(useAds: () => TResult) =>
  renderHook(() => {
    useHomePlace();
    return useAds();
  });

const renderNudge = async (surface: PlusSurface) => {
  const view = renderOnHome(() => useNudge(surface));
  await pass(0);
  return view;
};

/** To another screen for a second and back, for long enough for a page. */
async function comeBack(): Promise<void> {
  setFocus(false);
  await pass(1000);
  setFocus(true);
  await pass(500);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  HomeLook.start();
  Onyx.connectWithoutView({
    key: ONYXKEYS.PLUS_NUDGES,
    callback: value => {
      history = value ?? undefined;
    },
  });
});

beforeEach(async () => {
  mockFocus.isFocused = true;
  mockApp.isVisible = true;
  mockNetwork.isOffline = false;
  jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
  mockAuth.currentUser.metadata.creationTime = new Date(
    NOW - 100 * DAY,
  ).toUTCString();
  PlusActions.setFullScreenUp(false);
  FeatureFlags.setAccountID(ME);
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.USER_DATA_HYDRATED]: true,
    [ONYXKEYS.PREFERENCES]: {feed_intro_seen_at: NOW - DAY},
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: SESSIONS},
    [ONYXKEYS.CONFIG]: getConfig({KIROKU_PLUS: true}),
  });
  jest.useFakeTimers({
    now: NOW,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
});

afterEach(async () => {
  cleanup();
  HomeLook.leaveHome();
  // Whatever Onyx still waits for would hold up the next test.
  await jest.advanceTimersByTimeAsync(1500);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const storeMoment = (momentAt: number) =>
  change(() => Onyx.merge(ONYXKEYS.PLUS_NUDGES, {momentAt}));

// Has to be the first one here: whether Home was left before is remembered for as
// long as the app runs, and that's this file.
it('opens the page neither with the app nor on coming back to the app', async () => {
  await storeMoment(NOW - DAY);
  const {result} = await renderNudge('FULL_SCREEN');
  await pass(5000);
  expect(result.current).toBeNull();
  await leaveAppFor(10 * HOUR);
  await pass(5000);
  expect(result.current).toBeNull();
  expect(history?.momentAt).toBe(NOW - DAY);

  await comeBack();
  expect(result.current?.ad.id).toBe('ad_free');
});

describe('while there is nothing to decide', () => {
  it.each<[string, () => Promise<void>]>([
    ['the plan is off', () => setFlags({})],
    [
      "Plus can't be bought here",
      () => {
        jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.WEB);
        return Promise.resolve();
      },
    ],
    [
      'they have Plus',
      () =>
        change(() =>
          Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {
            plus: {status: 'active', never_ends: true},
          }),
        ),
    ],
    [
      'a session is live',
      () =>
        change(() =>
          Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
            ...finished('live', 0),
            ongoing: true,
          }),
        ),
    ],
    [
      'the ads are off',
      () => setFlags({KIROKU_PLUS: true}, {nudges: {level: 'off'}}),
    ],
  ])('hears nothing about sessions when %s', async (_name, arrange) => {
    await arrange();
    const renders = jest.fn();
    const {result} = renderOnHome(() => {
      renders();
      return useNudge('HOME_CARD');
    });
    await pass(1000);
    renders.mockClear();
    await change(() =>
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {added: finished('added', DAY)},
      }),
    );
    expect(result.current).toBeNull();
    expect(renders).not.toHaveBeenCalled();
  });
});

it('starts nothing when the app comes back with the plan off', async () => {
  await setFlags({});
  const renders = jest.fn();
  renderOnHome(() => {
    renders();
    return useNudge('HOME_CARD');
  });
  await pass(0);
  renders.mockClear();
  await leaveAppFor(61 * MINUTE);
  await pass(5000);
  act(() => HomeLook.touchHome());
  // Once, for the hour that `usePlus` goes by.
  expect(renders).toHaveBeenCalledTimes(1);
});

describe('on the web, where nothing is sold', () => {
  beforeEach(() => {
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.WEB);
  });

  it.each(['HOME_CARD', 'FEED_CARD'] as const)(
    'shows no %s, until a tester pretends that there is a store',
    async surface => {
      const {result} = await renderNudge(surface);
      expect(result.current).toBeNull();
      setFocus(false);
      await change(() =>
        Onyx.set(ONYXKEYS.PLUS_LAB, {plan: 'on', store: {isOn: true}}),
      );
      setFocus(true);
      expect(result.current?.ad.id).toBe('ad_free');
    },
  );
});

describe('the card on Home', () => {
  it('comes up on a calm day, and is counted once', async () => {
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current?.ad).toEqual({id: 'ad_free', feature: 'AD_FREE'});

    await change(() => result.current?.onShown());
    await change(() => result.current?.onShown());
    expect(history?.adsSeen).toEqual({ad_free: NOW});
    expect(history?.surfaces?.HOME_CARD?.shownAt).toEqual([NOW]);
    // Having been seen doesn't put the next one in its place.
    expect(result.current?.ad.id).toBe('ad_free');
  });

  it('is the same card on coming back, and after the app starts again', async () => {
    const {result, unmount} = await renderNudge('HOME_CARD');
    await change(() => result.current?.onShown());
    setFocus(false);
    await pass(2 * HOUR);
    setFocus(true);
    expect(result.current?.ad.id).toBe('ad_free');
    await change(() => result.current?.onShown());
    unmount();

    const again = await renderNudge('HOME_CARD');
    expect(again.result.current?.ad.id).toBe('ad_free');
    await change(() => again.result.current?.onShown());
    expect(history?.surfaces?.HOME_CARD?.shownAt).toHaveLength(1);
  });

  it('is a new one a day later, and says so to whoever counts', async () => {
    const {result} = await renderNudge('HOME_CARD');
    await change(() => result.current?.onShown());
    const before = result.current?.onShown;
    setFocus(false);
    await pass(21 * HOUR);
    setFocus(true);
    expect(result.current?.ad.id).toBe('palette');
    expect(result.current?.onShown).not.toBe(before);
    await change(() => result.current?.onShown());
    expect(history?.surfaces?.HOME_CARD?.shownAt).toHaveLength(2);
  });

  it('goes at once when it is closed, and stays away', async () => {
    const {result} = await renderNudge('HOME_CARD');
    await change(() => result.current?.onShown());
    await change(() => result.current?.onDismiss());
    expect(result.current).toBeNull();
    setFocus(false);
    await pass(3 * DAY);
    setFocus(true);
    expect(result.current).toBeNull();
    setFocus(false);
    await pass(DAY);
    setFocus(true);
    expect(result.current?.ad.id).toBe('palette');
  });

  it('goes when it is opened, and starts the count over', async () => {
    await change(() =>
      Onyx.set(ONYXKEYS.PLUS_NUDGES, {
        surfaces: {HOME_CARD: {dismissals: 3, lastAnsweredAt: NOW - 20 * DAY}},
      }),
    );
    const {result} = await renderNudge('HOME_CARD');
    await change(() => result.current?.onOpen());
    expect(result.current).toBeNull();
    expect(history?.surfaces?.HOME_CARD?.dismissals).toBe(0);
  });

  it('stays under a notice that comes up later', async () => {
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current).not.toBeNull();
    await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: true}));
    expect(result.current).not.toBeNull();
  });

  describe.each<[string, () => Promise<void>, () => Promise<void>]>([
    [
      'the update notice',
      () =>
        change(() =>
          Onyx.set(ONYXKEYS.MODAL, {
            isVisible: true,
            willAlertModalBecomeVisible: true,
          }),
        ),
      () => change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: false})),
    ],
    [
      'the one-time screen of the feed',
      async () => {
        await change(() => Onyx.set(ONYXKEYS.PREFERENCES, {}));
        await setFlags({KIROKU_PLUS: true, SESSION_FEED: true});
      },
      () =>
        change(() => Onyx.set(ONYXKEYS.PREFERENCES, {feed_intro_seen_at: NOW})),
    ],
    [
      'an invite to a session',
      async () => {
        await setFlags({
          KIROKU_PLUS: true,
          SHARED_SESSIONS: true,
          SESSION_OPS: true,
          SESSIONS_V2_SCHEMA: true,
        });
        await change(() =>
          Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
            [ME]: {
              session_invites: {
                party: {
                  session_id: 'party',
                  invited_by: 'account-b',
                  invited_at: NOW,
                },
              },
            },
          }),
        );
      },
      () =>
        change(() =>
          Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
            [ME]: {session_invites: {party: null}},
          }),
        ),
    ],
    [
      'an invite to join a session',
      async () => {
        await setFlags({
          KIROKU_PLUS: true,
          JOINED_SESSIONS: true,
          SESSION_OPS: true,
          SESSIONS_V2_SCHEMA: true,
        });
        await change(() =>
          Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
            [ME]: {
              joined_invites: {
                evening: {
                  joined_id: 'evening',
                  invited_by: 'account-b',
                  invited_at: NOW,
                  start_time: NOW,
                },
              },
            },
          }),
        );
      },
      () =>
        change(() =>
          Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
            [ME]: {joined_invites: {evening: null}},
          }),
        ),
    ],
    [
      'the question about drinks that came too late',
      async () => {
        await setFlags({
          KIROKU_PLUS: true,
          SHARED_SESSIONS: true,
          SESSION_OPS: true,
          SESSIONS_V2_SCHEMA: true,
        });
        await change(() =>
          Onyx.merge(ONYXKEYS.SESSION_OP_REJECTIONS, {op: LATE_DRINK_REFUSAL}),
        );
      },
      () => change(() => Onyx.set(ONYXKEYS.SESSION_OP_REJECTIONS, null)),
    ],
    [
      'the morning recap that has opened',
      async () => {
        await setFlags(RECAP_FLAGS);
        await change(() => RecapOpening.markOpened());
      },
      // It counts until the app comes to the front the next time.
      () => change(leaveAppAndComeBack),
    ],
    [
      'the bar after the morning recap',
      async () => {
        await setFlags(RECAP_FLAGS);
        await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, RECAP_ENDED));
      },
      () => change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, null)),
    ],
  ])('and %s', (name, cover, uncover) => {
    // It has the month under it, so it doesn't come in while they look at that.
    it('waits for the next look after it, a new card', async () => {
      await cover();
      const {result} = await renderNudge('HOME_CARD');
      expect(result.current).toBeNull();
      await uncover();
      await pass(5000);
      expect(result.current).toBeNull();
      setFocus(false);
      setFocus(true);
      expect(result.current).not.toBeNull();
    });

    it('is gone until the next look after it, if it was up and has to be', async () => {
      const {result} = await renderNudge('HOME_CARD');
      await change(() => result.current?.onShown());
      const ad = result.current?.ad.id;
      expect(ad).toBeDefined();
      await cover();
      // A notice lies over it, and a question right above it.
      const isGone = name !== 'the update notice';
      expect(result.current === null).toBe(isGone);
      await uncover();
      await pass(5000);
      expect(result.current === null).toBe(isGone);
      setFocus(false);
      setFocus(true);
      expect(result.current?.ad.id).toBe(ad);
    });

    it("waits for it, a card that wasn't answered an hour ago", async () => {
      await change(() =>
        Onyx.merge(ONYXKEYS.PLUS_NUDGES, {
          surfaces: {
            HOME_CARD: {lastShownAt: NOW - HOUR, lastAd: 'photos'},
          },
        }),
      );
      await cover();
      const {result} = await renderNudge('HOME_CARD');
      expect(result.current).toBeNull();
      await uncover();
      setFocus(false);
      setFocus(true);
      expect(result.current?.ad.id).toBe('photos');
    });
  });

  describe('with the morning recap', () => {
    afterEach(leaveAppAndComeBack);

    it.each(['MORNING_RECAP', 'SESSION_OPS'])(
      'minds nothing of it while %s is off',
      async flag => {
        await setFlags({...RECAP_FLAGS, [flag]: false});
        await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, RECAP_ENDED));
        act(() => RecapOpening.markOpened());
        const {result} = await renderNudge('HOME_CARD');
        setFocus(false);
        setFocus(true);
        expect(result.current?.ad.id).toBe('ad_free');
      },
    );

    it('comes up as ever while the recap may still open, and once it may not', async () => {
      await setFlags(RECAP_FLAGS);
      const renders = jest.fn();
      const {result} = renderOnHome(() => {
        renders();
        return useNudge('HOME_CARD');
      });
      await pass(0);
      setFocus(false);
      setFocus(true);
      expect(result.current?.ad.id).toBe('ad_free');
      renders.mockClear();
      // The first touch ends the chance. It may be on the button for a drink.
      act(() => RecapOpening.endChance('touch'));
      expect(renders).not.toHaveBeenCalled();
      expect(result.current?.ad.id).toBe('ad_free');
    });

    it('does not render when the bar goes as they start a session', async () => {
      await setFlags(RECAP_FLAGS);
      await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, RECAP_ENDED));
      act(() => RecapOpening.markOpened());
      const renders = jest.fn();
      renderOnHome(() => {
        renders();
        return useNudge('HOME_CARD');
      });
      await pass(0);
      renders.mockClear();
      await change(() => Onyx.set(ONYXKEYS.MORNING_RECAP_ENDED, null));
      expect(renders).not.toHaveBeenCalled();
    });
  });

  describe('is there at the first look or not at all', () => {
    it('and does not mind the screen that is still sliding away', async () => {
      mockFocus.isFocused = false;
      const {result} = await renderNudge('HOME_CARD');
      await change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: true}));
      setFocus(true);
      expect(result.current?.ad.id).toBe('ad_free');
    });

    it.each<[string, () => unknown, () => Promise<void>]>([
      [
        'the plan comes on',
        () => Onyx.set(ONYXKEYS.CONFIG, getConfig({})),
        () => setFlags({KIROKU_PLUS: true}),
      ],
      [
        'the sessions arrive',
        () => Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, null),
        () =>
          change(() =>
            Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: SESSIONS}),
          ),
      ],
      [
        'the phone is online again',
        () => {
          mockNetwork.isOffline = true;
        },
        () => {
          mockNetwork.isOffline = false;
          return change(() => Onyx.merge(ONYXKEYS.PLUS_NUDGES, {adsSeen: {}}));
        },
      ],
    ])('when %s later', async (_name, arrange, arrive) => {
      await change(arrange);
      const {result} = await renderNudge('HOME_CARD');
      expect(result.current).toBeNull();
      await arrive();
      await pass(5000);
      expect(result.current).toBeNull();
      await leaveAppFor(5 * MINUTE);
      await pass(5000);
      expect(result.current).toBeNull();

      setFocus(false);
      setFocus(true);
      expect(result.current).not.toBeNull();
    });
  });

  describe('as the app opens, before the server has answered', () => {
    const remember = (at: number) =>
      change(() =>
        Onyx.merge(ONYXKEYS.PLUS_NUDGES, {withoutPlus: {accountID: ME, at}}),
      );
    /** What's there in the first frame, before any timer has run. */
    const openApp = () => renderOnHome(() => useNudge('HOME_CARD'));
    const answer = (plus: UserPrivateData['plus'] | null = null) =>
      change(async () => {
        await Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {plus});
        await Onyx.merge(ONYXKEYS.USER_DATA_HYDRATED, true);
      });

    beforeEach(async () => {
      await change(() => Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, false));
      // The app has read all of it before its first screen. Here it was cleared
      // since, and has to be read again.
      const {unmount} = await renderNudge('FEED_CARD');
      unmount();
    });

    it('is in the first frame when the last answer was a no', async () => {
      await remember(NOW - 6 * DAY);
      const {result} = openApp();
      expect(result.current?.ad.id).toBe('ad_free');

      // The same no again changes nothing, and counts from now.
      await answer();
      await pass(5000);
      expect(result.current?.ad.id).toBe('ad_free');
      expect(history?.withoutPlus).toEqual({accountID: ME, at: NOW});
    });

    it.each<[string, () => Promise<void>]>([
      ['there is no last answer', () => Promise.resolve()],
      ['it is eight days old', () => remember(NOW - 8 * DAY)],
      [
        'it was about somebody else',
        () =>
          change(() =>
            Onyx.merge(ONYXKEYS.PLUS_NUDGES, {
              withoutPlus: {accountID: 'account-b', at: NOW},
            }),
          ),
      ],
    ])('waits for the next look when %s', async (_name, arrange) => {
      await arrange();
      const {result} = openApp();
      expect(result.current).toBeNull();
      // No answer is faster than the first frame.
      await pass(0);
      await answer();
      await pass(5000);
      expect(result.current).toBeNull();

      setFocus(false);
      setFocus(true);
      expect(result.current).not.toBeNull();
    });

    it('goes at once when the answer is a yes, which is then the last', async () => {
      await remember(NOW - DAY);
      const {result} = openApp();
      expect(result.current).not.toBeNull();
      await answer({
        status: 'active',
        since: NOW,
        never_ends: true,
        will_renew: false,
        updated_at: NOW,
      });
      expect(result.current).toBeNull();
      expect(history?.withoutPlus).toBeUndefined();
    });

    // A write on its way makes a key count as one that's still being read.
    it.each<[string, () => unknown]>([
      [
        "the server's record",
        () => Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {plus: null}),
      ],
      [
        "the store's answer",
        () => Onyx.merge(ONYXKEYS.PLUS_STORE_STATE, {accountID: ME}),
      ],
      [
        'the live session',
        () => {
          // It's read once the plan is on, so that goes off and on again. The
          // other call is what tells whoever goes by the flags.
          FeatureFlags.setDevOverride('KIROKU_PLUS', false);
          FeatureFlags.setIsInternalBuild(true);
          FeatureFlags.setDevOverride('KIROKU_PLUS', undefined);
          FeatureFlags.setIsInternalBuild(false);
        },
      ],
      [
        'what may be over Home',
        () => Onyx.merge(ONYXKEYS.PREFERENCES, {feed_intro_seen_at: NOW}),
      ],
      [
        'the history of the ads',
        () => Onyx.merge(ONYXKEYS.PLUS_NUDGES, {firstUsedAt: NOW - 50 * DAY}),
      ],
    ])('waits for the next look while %s is read', async (_name, read) => {
      await remember(NOW - DAY);
      act(() => {
        read();
      });
      const {result} = openApp();
      expect(result.current).toBeNull();
    });

    it('keeps to every other rule', async () => {
      await remember(NOW - DAY);
      await change(() =>
        Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [ME]: {tonight: finished('tonight', 2 * HOUR)},
        }),
      );
      expect(openApp().result.current).toBeNull();
    });

    it('is the only one that comes by the last answer', async () => {
      await remember(NOW - DAY);
      await storeMoment(NOW - DAY);
      const feed = await renderNudge('FEED_CARD');
      const page = await renderNudge('FULL_SCREEN');
      await comeBack();
      expect(feed.result.current).toBeNull();
      expect(page.result.current).toBeNull();
    });
  });

  describe('remembers a no for the next time', () => {
    it("once the store has said it as well, where there's one to ask", async () => {
      jest.spyOn(Subscriptions, 'isStoreAsked').mockReturnValue(true);
      await renderNudge('HOME_CARD');
      expect(history?.withoutPlus).toBeUndefined();
      await change(() =>
        Onyx.set(ONYXKEYS.PLUS_STORE_STATE, {
          accountID: ME,
          isActive: false,
          updatedAt: NOW,
        }),
      );
      expect(history?.withoutPlus).toEqual({accountID: ME, at: NOW});
    });

    it('but not while the plan is off, or from a tester', async () => {
      await setFlags({});
      const off = await renderNudge('HOME_CARD');
      expect(history?.withoutPlus).toBeUndefined();
      off.unmount();

      await change(() => Onyx.set(ONYXKEYS.PLUS_LAB, {identity: 'free'}));
      await setFlags({KIROKU_PLUS: true});
      await renderNudge('HOME_CARD');
      expect(history?.withoutPlus).toBeUndefined();
    });
  });

  describe('when the app comes back with Home on screen', () => {
    /** Home without a card, for want of a connection. */
    const openOffline = async () => {
      mockNetwork.isOffline = true;
      const view = await renderNudge('HOME_CARD');
      expect(view.result.current).toBeNull();
      return view;
    };
    const goOnline = (rerender: (props: unknown) => void) => {
      mockNetwork.isOffline = false;
      rerender({});
    };

    it('is there at once after 61 minutes', async () => {
      const {result} = await openOffline();
      mockNetwork.isOffline = false;
      await leaveAppFor(61 * MINUTE);
      expect(result.current?.ad.id).toBe('ad_free');
    });

    it('stays away after five', async () => {
      const {result} = await openOffline();
      mockNetwork.isOffline = false;
      await leaveAppFor(5 * MINUTE);
      expect(result.current).toBeNull();
      await pass(5000);
      expect(result.current).toBeNull();
    });

    it.each([
      [250, true],
      [350, false],
    ])(
      'waits 300 ms for a connection, so after %i ms it is %s',
      async (ms, isUp) => {
        const {result, rerender} = await openOffline();
        await leaveAppFor(61 * MINUTE);
        await pass(ms);
        goOnline(rerender);
        await pass(5000);
        expect(result.current !== null).toBe(isUp);
      },
    );

    it('stays away once they have touched Home', async () => {
      const {result, rerender} = await openOffline();
      // This one was before they left, so it isn't the one that counts.
      act(() => HomeLook.touchHome());
      await leaveAppFor(61 * MINUTE);
      await pass(100);
      act(() => HomeLook.touchHome());
      goOnline(rerender);
      await pass(5000);
      expect(result.current).toBeNull();
    });

    it('is still the same card when it was up before', async () => {
      const {result} = await renderNudge('HOME_CARD');
      await change(() => result.current?.onShown());
      await leaveAppFor(5 * MINUTE);
      expect(result.current?.ad.id).toBe('ad_free');
      await leaveAppFor(61 * MINUTE);
      expect(result.current?.ad.id).toBe('ad_free');
      await change(() => result.current?.onShown());
      expect(history?.surfaces?.HOME_CARD?.shownAt).toHaveLength(1);
    });
  });

  it('keeps quiet offline and after a drink', async () => {
    mockNetwork.isOffline = true;
    const offline = await renderNudge('HOME_CARD');
    expect(offline.result.current).toBeNull();
    offline.unmount();

    mockNetwork.isOffline = false;
    await change(() =>
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {tonight: finished('tonight', 2 * HOUR)},
      }),
    );
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current).toBeNull();
  });

  it.each<[string, number, number, boolean]>([
    ['quiet for a new account on a phone that knows the app', 3, 100, false],
    ['up for an old account on a new phone', 100, 0, true],
  ])(
    'goes by the age of the account: %s',
    async (_name, accountDays, phoneDays, isUp) => {
      mockAuth.currentUser.metadata.creationTime = new Date(
        NOW - accountDays * DAY,
      ).toUTCString();
      await change(() =>
        Onyx.merge(ONYXKEYS.PLUS_NUDGES, {firstUsedAt: NOW - phoneDays * DAY}),
      );
      const {result} = await renderNudge('HOME_CARD');
      expect(result.current !== null).toBe(isUp);
    },
  );

  it('counts the first week from here when the account does not say', async () => {
    mockAuth.currentUser.metadata.creationTime = undefined;
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current).toBeNull();
    expect(history?.firstUsedAt).toBe(NOW);
    setFocus(false);
    await pass(7 * DAY + 1);
    setFocus(true);
    expect(result.current).not.toBeNull();
  });
});

describe('the page over Home', () => {
  it('needs a finished session', async () => {
    const {result} = await renderNudge('FULL_SCREEN');
    await comeBack();
    expect(result.current).toBeNull();
  });

  it('comes up once for it, and stays until it is answered', async () => {
    await storeMoment(NOW - DAY);
    const {result} = await renderNudge('FULL_SCREEN');
    await comeBack();
    expect(result.current?.ad.id).toBe('ad_free');
    expect(PlusActions.getIsFullScreenUp()).toBe(true);
    await change(() => result.current?.onShown());
    expect(history?.momentAt).toBeUndefined();
    expect(history?.surfaces?.FULL_SCREEN?.shownAt).toHaveLength(1);

    await pass(2 * HOUR);
    expect(result.current?.ad.id).toBe('ad_free');

    await change(() => result.current?.onDismiss());
    expect(result.current).toBeNull();
    expect(PlusActions.getIsFullScreenUp()).toBe(false);
    await comeBack();
    expect(result.current).toBeNull();
  });

  it('comes up the day after, not on the way out of the session', async () => {
    await change(() =>
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {tonight: finished('tonight', 0)},
      }),
    );
    const {result} = await renderNudge('FULL_SCREEN');
    setFocus(false);
    await change(() => PlusActions.armMoment(NOW));
    setFocus(true);
    await pass(500);
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBe(NOW);

    await pass(7 * HOUR);
    await comeBack();
    expect(result.current).toBeNull();
    await pass(HOUR);
    expect(result.current).toBeNull();
    await comeBack();
    expect(result.current).not.toBeNull();
  });

  // Yesterday's session, added just now.
  it('waits for hours after a session was added, however old it is', async () => {
    await storeMoment(NOW);
    const {result} = await renderNudge('FULL_SCREEN');
    await comeBack();
    expect(result.current).toBeNull();
    await pass(7 * HOUR);
    await comeBack();
    expect(result.current).toBeNull();
    await pass(HOUR);
    await comeBack();
    expect(result.current).not.toBeNull();
  });

  it.each([
    [600, true],
    [800, false],
  ])(
    'waits for what is loading for 700 ms, so with %i ms it is %s',
    async (ms, isUp) => {
      await storeMoment(NOW - DAY);
      await change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: true}));
      const {result} = await renderNudge('FULL_SCREEN');
      setFocus(false);
      await pass(1000);
      setFocus(true);
      await pass(ms);
      await change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: false}));
      await pass(5000);
      expect(result.current !== null).toBe(isUp);
    },
  );

  it('leaves the morning of a recap alone', async () => {
    await storeMoment(NOW - DAY);
    await setFlags(RECAP_FLAGS);
    act(() => RecapOpening.markOpened());
    const {result} = await renderNudge('FULL_SCREEN');
    // From the recap to Home, and from anywhere else after that.
    await comeBack();
    await comeBack();
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBe(NOW - DAY);

    act(leaveAppAndComeBack);
    await comeBack();
    expect(result.current).not.toBeNull();
  });

  // It opens by itself as well, and goes first (docs/whats-new.md, 3).
  it.each<[string, () => void]>([
    ['opened', () => RecapOpening.endChance('whatsNew')],
    ['was taken away by a touch', () => RecapOpening.endChance('touch')],
  ])(
    "leaves a return alone on which a release's screen %s, at no cost to its pace",
    async (_name, end) => {
      await storeMoment(NOW - DAY);
      act(() => {
        RecapOpening.startCounting();
        expect(RecapOpening.startWhatsNew()).toBe(true);
        end();
      });
      const {result} = await renderNudge('FULL_SCREEN');
      await comeBack();
      await comeBack();
      expect(result.current).toBeNull();
      // The session still waits, and nothing counts as shown.
      expect(history?.momentAt).toBe(NOW - DAY);
      expect(history?.surfaces).toBeUndefined();

      act(leaveAppAndComeBack);
      await comeBack();
      expect(result.current).not.toBeNull();
    },
  );

  const openMenu = (willAlertModalBecomeVisible: boolean) =>
    Onyx.merge(ONYXKEYS.MODAL, {willAlertModalBecomeVisible});
  it.each<[string, number, () => Promise<void>]>([
    [
      'they touch Home before it',
      100,
      () => change(() => HomeLook.touchHome()),
    ],
    [
      'they touch Home while it waits',
      450,
      () => change(() => HomeLook.touchHome()),
    ],
    [
      'the plus menu was open for a moment',
      100,
      async () => {
        await change(() => openMenu(true));
        await change(() => openMenu(false));
      },
    ],
  ])('leaves this return alone when %s', async (_name, after, begin) => {
    await storeMoment(NOW - DAY);
    const {result} = await renderNudge('FULL_SCREEN');
    setFocus(false);
    await pass(1000);
    await change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: after > 400}));
    setFocus(true);
    await pass(after);
    await begin();
    await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: false}));
    // In two steps, or the page would come and go before it's drawn.
    await pass(500);
    expect(result.current).toBeNull();
    await pass(5000);
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBe(NOW - DAY);

    await comeBack();
    expect(result.current).not.toBeNull();
  });

  const goAwayBy: Array<[string, () => unknown]> = [
    ['they touch Home', () => HomeLook.touchHome()],
    ['the plus menu opens', () => openMenu(true)],
    ['another screen opens', () => HomeLook.leaveHome()],
  ];
  // The button on Home says so before there is a session. That's enough, with no
  // touch before it.
  const startSession = () =>
    Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, 'Starting session...');

  it.each([...goAwayBy, ['a session is started', startSession] as const])(
    'is taken back when %s before it is all the way up',
    async (_name, begin) => {
      await storeMoment(NOW - DAY);
      const {result} = await renderNudge('FULL_SCREEN');
      await comeBack();
      expect(result.current).not.toBeNull();
      await change(begin);
      expect(result.current).toBeNull();
      expect(PlusActions.getIsFullScreenUp()).toBe(false);

      // Nor does it come after all, and nobody has seen or closed one.
      await change(() => openMenu(false));
      await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null));
      await pass(5000);
      expect(result.current).toBeNull();
      expect(history?.surfaces?.FULL_SCREEN).toBeUndefined();
      expect(history?.momentAt).toBe(NOW - DAY);

      await comeBack();
      expect(result.current).not.toBeNull();
    },
  );

  // No touch comes before that, and a month that changes opens nothing.
  describe.each(SCREEN_READERS)('with %s', (_name, press) => {
    function Page() {
      return useNudge('FULL_SCREEN') ? <View testID="page" /> : null;
    }
    const findPage = () => screen.queryByTestId('page');
    const comeHome = async () => {
      await storeMoment(NOW - DAY);
      // The page is drawn beside the screens, and not on Home.
      render(
        <>
          <HomeTouchArea>
            <PressableWithoutFeedback
              accessibilityLabel="Next month"
              testID="next-month"
            />
          </HomeTouchArea>
          <Page />
          <PressableWithoutFeedback accessibilityLabel="Close" testID="close" />
        </>,
      );
      await pass(0);
      setFocus(false);
      await pass(1000);
      setFocus(true);
    };
    const expectOnlyNextTime = async () => {
      await pass(5000);
      expect(findPage()).toBeNull();
      expect(history?.surfaces?.FULL_SCREEN).toBeUndefined();
      expect(history?.momentAt).toBe(NOW - DAY);
      await comeBack();
      expect(findPage()).not.toBeNull();
    };

    it('leaves this return alone when they change the month before it', async () => {
      await comeHome();
      await pass(100);
      press('next-month');
      await pass(500);
      expect(findPage()).toBeNull();
      await expectOnlyNextTime();
    });

    it('is taken back when they change the month before it is all the way up', async () => {
      await comeHome();
      await pass(500);
      expect(findPage()).not.toBeNull();
      press('next-month');
      expect(findPage()).toBeNull();
      await expectOnlyNextTime();
    });

    it('does not take its own buttons for Home', async () => {
      await comeHome();
      await pass(500);
      const listener = jest.fn();
      const stopListening = HomeLook.subscribeToHomeTouch(listener);
      press('close');
      expect(listener).not.toHaveBeenCalled();
      press('next-month');
      expect(listener).toHaveBeenCalledTimes(1);
      stopListening();
    });
  });

  // By then the touches on Home are over, so that one can't be.
  it.each(goAwayBy.slice(1))(
    'is over when %s once it is up',
    async (_name, begin) => {
      await storeMoment(NOW - DAY);
      const {result} = await renderNudge('FULL_SCREEN');
      await comeBack();
      await change(() => result.current?.onShown());
      await change(begin);
      expect(result.current).toBeNull();
      expect(PlusActions.getIsFullScreenUp()).toBe(false);
      expect(history?.surfaces?.FULL_SCREEN?.shownAt).toHaveLength(1);
      expect(history?.surfaces?.FULL_SCREEN?.lastAnsweredAt).toBeUndefined();

      await change(() => openMenu(false));
      await comeBack();
      expect(result.current).toBeNull();
    },
  );

  // The menu is known a moment later than it opens.
  it('makes way for a menu that opens in the same moment', async () => {
    await storeMoment(NOW - DAY);
    const {result} = await renderNudge('FULL_SCREEN');
    setFocus(false);
    await pass(1000);
    setFocus(true);
    await pass(399);
    await change(() => {
      openMenu(true);
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBeNull();
    await pass(5000);
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBe(NOW - DAY);
  });

  const answeredCard = {
    surfaces: {
      HOME_CARD: {lastShownAt: NOW - 2 * HOUR, lastAnsweredAt: NOW - HOUR},
    },
  };
  it.each<[string, () => unknown, () => unknown]>([
    [
      'a session is live',
      () =>
        Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
          ...finished('live', 0),
          ongoing: true,
        }),
      () => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null),
    ],
    [
      'something is open over Home',
      () => Onyx.set(ONYXKEYS.MODAL, {isVisible: true}),
      () => Onyx.set(ONYXKEYS.MODAL, {isVisible: false}),
    ],
    [
      'the phone is offline',
      () => {
        mockNetwork.isOffline = true;
      },
      () => {
        mockNetwork.isOffline = false;
      },
    ],
    [
      'the card on Home was up a while ago',
      () => Onyx.merge(ONYXKEYS.PLUS_NUDGES, answeredCard),
      () => jest.advanceTimersByTime(20 * HOUR),
    ],
  ])('waits for the next return while %s', async (_name, stop, allow) => {
    await storeMoment(NOW - DAY);
    await change(stop);
    const {result} = await renderNudge('FULL_SCREEN');
    await comeBack();
    await pass(5000);
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBe(NOW - DAY);

    // Not while they are looking at Home, however calm it got.
    await change(allow);
    await pass(5000);
    expect(result.current).toBeNull();
    await comeBack();
    expect(result.current).not.toBeNull();
  });

  it('gives up when they leave again at once', async () => {
    await storeMoment(NOW - DAY);
    mockNetwork.isOffline = true;
    const {result, rerender} = await renderNudge('FULL_SCREEN');
    await comeBack();
    setFocus(false);
    mockNetwork.isOffline = false;
    rerender({});
    await pass(5000);
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBe(NOW - DAY);
  });

  it.each<[string, PlusNudges]>([
    [
      'one was up last week',
      {surfaces: {FULL_SCREEN: {lastShownAt: NOW - 7 * DAY}}},
    ],
    [
      'there were two this month',
      {surfaces: {FULL_SCREEN: {shownAt: [NOW - 29 * DAY, NOW - 12 * DAY]}}},
    ],
  ])('lets the session go when %s', async (_name, before) => {
    await change(() => Onyx.merge(ONYXKEYS.PLUS_NUDGES, before));
    await storeMoment(NOW - DAY);
    const {result} = await renderNudge('FULL_SCREEN');
    await comeBack();
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBeUndefined();
  });

  it('lets a session go that is three days old', async () => {
    await storeMoment(NOW - 3 * DAY);
    const {result} = await renderNudge('FULL_SCREEN');
    await comeBack();
    expect(result.current).toBeNull();
    expect(history?.momentAt).toBeUndefined();
  });

  it('goes before the card on Home, which then keeps its distance', async () => {
    await storeMoment(NOW - DAY);
    mockFocus.isFocused = false;
    const {result} = renderOnHome(() => ({
      card: useNudge('HOME_CARD'),
      page: useNudge('FULL_SCREEN'),
    }));
    await pass(0);
    setFocus(true);
    await pass(0);
    expect(result.current).toEqual({card: null, page: null});
    await pass(500);
    expect(result.current.page).not.toBeNull();
    expect(result.current.card).toBeNull();

    await change(() => result.current.page?.onShown());
    await change(() => result.current.page?.onDismiss());
    await pass(1000);
    expect(result.current).toEqual({card: null, page: null});
  });
});

it('lets the card on Home go first on the third day, and the page waits', async () => {
  await storeMoment(NOW - 2 * DAY);
  mockFocus.isFocused = false;
  const {result} = renderOnHome(() => ({
    card: useNudge('HOME_CARD'),
    page: useNudge('FULL_SCREEN'),
  }));
  await pass(0);
  setFocus(true);
  expect(result.current.card).not.toBeNull();
  await change(() => result.current.card?.onShown());
  await pass(5000);
  expect(result.current.card).not.toBeNull();
  expect(result.current.page).toBeNull();
});

// It would push the month down under somebody, or come over an open menu.
it.each([
  ['HOME_CARD', 'with the next visit'],
  ['FULL_SCREEN', 'never again'],
] as const)(
  'a session from another phone ends the visit of %s, which comes %s',
  async (surface, after) => {
    await storeMoment(surface === 'FULL_SCREEN' ? NOW - DAY : NOW - 9 * DAY);
    const {result} = await renderNudge(surface);
    await comeBack();
    await change(() => result.current?.onShown());
    expect(result.current).not.toBeNull();

    await change(() =>
      Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
        ...finished('live', 0),
        ongoing: true,
      }),
    );
    expect(result.current).toBeNull();
    // Called off, with Home in front all along.
    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
    await pass(5000);
    expect(result.current).toBeNull();

    await comeBack();
    expect(result.current !== null).toBe(after === 'with the next visit');
  },
);

// They haven't drunk anything there, so no quiet hours hold an ad back. As long as
// the server hasn't confirmed it the session is still here, and Home keeps the
// question about a friend who might be nearby, which goes by the same.
it.each(['HOME_CARD', 'FEED_CARD', 'FULL_SCREEN'] as const)(
  'no %s comes up next to a friend who might be nearby, on leaving a session',
  async surface => {
    await storeMoment(surface === 'FULL_SCREEN' ? NOW - DAY : NOW - 9 * DAY);
    const {result} = renderHook(
      () => {
        useHomePlace();
        return {
          nudge: useNudge(surface),
          nearbySessionID: useNearbyFriends().liveSessionID,
        };
      },
      {wrapper: OnyxProvider},
    );
    setFocus(false);
    await change(() => {
      Onyx.set(`${ONYXKEYS.COLLECTION.SHARED_SESSION}party`, {
        members: {[ME]: {status: 'active', pending_removal: true}},
      } as unknown as SharedSession);
      return Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
        id: 'party',
        type: CONST.SESSION.TYPES.LIVE,
        start_time: NOW - HOUR,
        ongoing: true,
      });
    });
    await comeBack();
    await pass(5000);
    expect(result.current).toEqual({nudge: null, nearbySessionID: 'party'});

    await change(() => Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null));
    await comeBack();
    expect(result.current.nudge).not.toBeNull();
    expect(result.current.nearbySessionID).toBeUndefined();
  },
);

// They go by the last look at Home, which is older than the session.
describe.each(['FEED_CARD', 'HOME_CARD'] as const)(
  'no %s comes up new while a session is live',
  surface => {
    const startSession = () =>
      change(() =>
        Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
          ...finished('live', 0),
          ongoing: true,
        }),
      );
    const goOnline = async (rerender: (props: unknown) => void) => {
      mockNetwork.isOffline = false;
      rerender({});
      await pass(1000);
    };

    it.each<[string, () => Promise<void>]>([
      [
        'that is just being opened',
        async () => {
          await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, 'Starting'));
          await startSession();
        },
      ],
      [
        "whose screen is in front, also when they're back in the app",
        async () => {
          await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, 'Starting'));
          await startSession();
          setFocus(false);
          await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null));
          await leaveAppFor(2 * HOUR);
        },
      ],
      ['that began on another phone', startSession],
    ])('%s', async (_name, start) => {
      mockNetwork.isOffline = true;
      const {result, rerender} = await renderNudge(surface);
      expect(result.current).toBeNull();
      await start();
      await goOnline(rerender);
      expect(result.current).toBeNull();
      setFocus(false);
      setFocus(true);
      await pass(1000);
      expect(result.current).toBeNull();
    });
  },
);

describe('the card in the feed', () => {
  it('has the ads in the order they are due, and keeps it', async () => {
    const {result} = await renderNudge('FEED_CARD');
    // No crews on this phone, so no ad about them.
    const order = ['ad_free', 'palette', 'spritz', 'coin', 'photos'];
    expect(result.current?.ads.map(({id}) => id)).toEqual(order);
    await change(() => result.current?.onShown('ad_free'));
    await change(() => result.current?.onShown('palette'));
    expect(result.current?.ads.map(({id}) => id)).toEqual(order);
    expect(history?.adsSeen).toEqual({
      ad_free: NOW,
      palette: NOW,
    });
  });

  it("doesn't mind what is open over the feed", async () => {
    await change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: true}));
    const {result} = await renderNudge('FEED_CARD');
    expect(result.current).not.toBeNull();
  });
});

it('shows a tester the ad they asked for, whatever the rules say', async () => {
  mockNetwork.isOffline = true;
  const {result} = await renderNudge('FULL_SCREEN');
  await change(async () =>
    PlusActions.PlusLab.showNudge('FULL_SCREEN', 'photos'),
  );
  expect(result.current?.ad).toEqual({
    id: 'photos',
    feature: 'SESSION_PHOTOS',
  });
  await change(() => result.current?.onShown());
  await change(() => result.current?.onDismiss());
  expect(result.current).toBeNull();
  expect(history?.surfaces).toBeUndefined();
});
