/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * An ad on Home (`useNudge`), against real Onyx. The rules themselves are in
 * libs/Plus/nudges.test.ts; this is how they are fed: that nobody hears about
 * sessions while there's nothing to decide, that one ad stays put for a visit
 * and is counted once, and that the page and the card don't meet.
 */
import {act, cleanup, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useNudge from '@hooks/useNudge';
import * as useCachedDrinkingSessions from '@hooks/useCachedDrinkingSessions';
import * as FeatureFlags from '@libs/FeatureFlags';
import type {PlusSurface} from '@libs/Plus/plan';
import * as PlusActions from '@userActions/Plus';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, PlusNudges} from '@src/types/onyx';

const ME = 'account-a';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 5, 15, 12).getTime();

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
  const {useEffect, useSyncExternalStore} = jest.requireActual<{
    useEffect: (effect: () => unknown, deps: unknown[]) => void;
    useSyncExternalStore: <T>(
      subscribe: (listener: () => void) => () => void,
      getSnapshot: () => T,
    ) => T;
  }>('react');
  return {
    __esModule: true,
    useFocusEffect: (effect: () => unknown) => {
      const isFocused = useSyncExternalStore(
        listener => {
          mockFocus.listeners.add(listener);
          return () => mockFocus.listeners.delete(listener);
        },
        () => mockFocus.isFocused,
      );
      useEffect(() => (isFocused ? effect() : undefined), [effect, isFocused]);
    },
  };
});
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

const finished = (id: string, ago: number): DrinkingSession =>
  ({
    id,
    type: CONST.SESSION.TYPES.LIVE,
    start_time: NOW - ago - 4 * HOUR,
    end_time: NOW - ago,
    ongoing: false,
  }) as DrinkingSession;

const SESSIONS = Object.fromEntries(
  [3, 9, 15, 22].map(days => [`s${days}`, finished(`s${days}`, days * DAY)]),
);

const getConfig = (flags: Record<string, boolean>, plus_plan?: unknown) => ({
  app_settings: {},
  maintenance: {maintenance_mode: false},
  feature_flags: flags,
  plus_plan,
});

const setFlags = (flags: Record<string, boolean>, plus_plan?: unknown) =>
  change(() => Onyx.set(ONYXKEYS.CONFIG, getConfig(flags, plus_plan)));

let history: PlusNudges | undefined;

const renderNudge = async (surface: PlusSurface) => {
  const view = renderHook(() => useNudge(surface));
  await pass(0);
  return view;
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  Onyx.connectWithoutView({
    key: ONYXKEYS.PLUS_NUDGES,
    callback: value => {
      history = value ?? undefined;
    },
  });
});

beforeEach(async () => {
  mockFocus.isFocused = true;
  mockNetwork.isOffline = false;
  mockAuth.currentUser.metadata.creationTime = new Date(
    NOW - 100 * DAY,
  ).toUTCString();
  PlusActions.consumeMoment();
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
  // Whatever Onyx still waits for would hold up the next test.
  await jest.advanceTimersByTimeAsync(1500);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('while there is nothing to decide', () => {
  it.each<[string, () => Promise<void>]>([
    ['the plan is off', () => setFlags({})],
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
    const read = jest.spyOn(useCachedDrinkingSessions, 'default');
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current).toBeNull();
    expect(read).toHaveBeenCalled();
    read.mock.calls.forEach(([isNeeded]) => expect(isNeeded).toBe(false));
  });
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

  it('waits for the update notice, and then stays under the next one', async () => {
    await change(() => Onyx.set(ONYXKEYS.MODAL, {isVisible: true}));
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current).toBeNull();
    await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: false}));
    expect(result.current).not.toBeNull();
    await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: true}));
    expect(result.current).not.toBeNull();
  });

  it('waits for the one-time screen of the feed', async () => {
    await change(() => Onyx.set(ONYXKEYS.PREFERENCES, {}));
    await setFlags({KIROKU_PLUS: true, SESSION_FEED: true});
    const {result} = await renderNudge('HOME_CARD');
    expect(result.current).toBeNull();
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
  it('needs a finished session to have been closed', async () => {
    const {result} = await renderNudge('FULL_SCREEN');
    await pass(10 * HOUR);
    expect(result.current).toBeNull();

    setFocus(false);
    PlusActions.armMoment();
    setFocus(true);
    expect(result.current).toBeNull();
    await pass(500);
    expect(result.current?.ad.id).toBe('ad_free');
    expect(PlusActions.getIsFullScreenUp()).toBe(true);

    // It's still up when Home comes back from behind it.
    await change(() => result.current?.onShown());
    setFocus(false);
    await pass(10_000);
    setFocus(true);
    await pass(500);
    expect(result.current?.ad.id).toBe('ad_free');

    await change(() => result.current?.onDismiss());
    expect(result.current).toBeNull();
    expect(PlusActions.getIsFullScreenUp()).toBe(false);
  });

  it('spends the moment on a no', async () => {
    mockNetwork.isOffline = true;
    PlusActions.armMoment();
    const {result, rerender} = await renderNudge('FULL_SCREEN');
    await pass(500);
    expect(result.current).toBeNull();
    await pass(5000);
    mockNetwork.isOffline = false;
    rerender({});
    await pass(5000);
    expect(result.current).toBeNull();
    expect(PlusActions.isMomentWaiting()).toBe(false);
  });

  it('goes before the card on Home, which then keeps its distance', async () => {
    PlusActions.armMoment();
    const {result} = renderHook(() => ({
      card: useNudge('HOME_CARD'),
      page: useNudge('FULL_SCREEN'),
    }));
    await pass(0);
    expect(result.current).toEqual({card: null, page: null});
    await pass(1000);
    expect(result.current.page).not.toBeNull();
    expect(result.current.card).toBeNull();

    await change(() => result.current.page?.onShown());
    await change(() => result.current.page?.onDismiss());
    await pass(1000);
    expect(result.current).toEqual({card: null, page: null});
  });
});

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
