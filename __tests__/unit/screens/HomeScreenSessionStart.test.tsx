/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test writes what starting a session writes, in the same order */

/**
 * Starting a session with our own ads on Home (docs/premium.md, 1 and 4.2).
 * Logging is never slowed, so from the tap on "Live" until Home is looked at
 * again the ads have nothing to do: they stay where they are, behind the
 * session's screen, and are gone in the moment Home comes back. If Home puts up
 * its content anew meanwhile, they go with the old and don't come with the new.
 * With the plan off, Home does as much as it did before there was one.
 *
 * It's the real Home with the real feed, hooks and ads, against real Onyx. What
 * is counted is how often each of them renders.
 */
import {act, cleanup, render, screen} from '@testing-library/react-native';
import type {ReactTestInstance} from 'react-test-renderer';
import React from 'react';
import Onyx from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import * as HomeLook from '@libs/Plus/homeLook';
import HomeScreen from '@screens/HomeScreen';
import PlusFullScreenHost from '@components/PlusAds/PlusFullScreenHost';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, PlusNudges} from '@src/types/onyx';

const ME = 'me';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 5, 15, 18).getTime();

/** Every render of ours, by what it was. */
const mockRenders: string[] = [];

function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockPassThrough() {
  return {
    __esModule: true,
    default: ({children}: {children: React.ReactNode}) => children,
  };
}
function mockValue(value: unknown) {
  return {__esModule: true, default: () => value};
}

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/PlusAds/PlusFeedCard', () => {
  const {View} = jest.requireActual<{View: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: () => {
      mockRenders.push('feed ad');
      return <View testID="feed-ad" />;
    },
  };
});
// Nothing but `SessionFeed` calls it, once for each render.
jest.mock('@hooks/useNewFeedItems', () => ({
  __esModule: true,
  default: () => {
    mockRenders.push('feed');
    return {count: 0, isWholePage: false, ownerIDs: [], markSeen: () => {}};
  },
}));

// The list's contract without its windowing. A row renders again when its item
// or the way it's drawn has changed.
jest.mock('@shopify/flash-list', () => {
  const {memo, useEffect} = jest.requireActual<typeof React>('react');
  const {View} = jest.requireActual<{View: React.ElementType}>('react-native');
  type RowProps = {
    item: unknown;
    renderItem: (info: {item: unknown}) => React.ReactNode;
  };
  const Row = memo(({item, renderItem}: RowProps) => renderItem({item}));
  return {
    __esModule: true,
    FlashList: ({
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
      onLayout,
    }: {
      data?: unknown[];
      renderItem: RowProps['renderItem'];
      keyExtractor: (item: unknown) => string;
      ListHeaderComponent: React.ReactNode;
      onLayout: (event: unknown) => void;
    }) => {
      useEffect(() => {
        onLayout({nativeEvent: {layout: {height: 700}}});
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as a list that keeps its size
      }, []);
      return (
        <View testID="list">
          {ListHeaderComponent}
          {data?.map(item => (
            <Row key={keyExtractor(item)} item={item} renderItem={renderItem} />
          ))}
        </View>
      );
    },
  };
});
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {View} = jest.requireActual<{View: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: () => <View testID="feed-session" />,
  };
});
jest.mock('@components/SessionFeed/SessionFeedFooter', () => mockNothing());
jest.mock('@components/SessionFeed/SessionFeedMenu', () => mockNothing());
jest.mock('@components/SessionFeed/BackToTopButton', () => mockNothing());
jest.mock('@components/SessionFeed/NewSessionsButton', () => mockNothing());
jest.mock('@components/SessionFeed/openFeedSession', () => mockNothing());
jest.mock('@components/PlusAds/openAdTarget', () => mockNothing());
jest.mock('@components/PlusAds/PlusAdPicture', () => mockNothing());
jest.mock('@components/PlusAds/PlusFullScreenPage', () => mockNothing());
jest.mock('@components/Plus/PlusCoin', () => mockNothing());

// Home's focus, which the test moves.
const mockFocus = {
  isFocused: true,
  listeners: new Set<() => void>(),
};
jest.mock('@react-navigation/native', () => {
  const {useEffect, useSyncExternalStore} =
    jest.requireActual<typeof React>('react');
  const subscribe = (listener: () => void) => {
    mockFocus.listeners.add(listener);
    return () => {
      mockFocus.listeners.delete(listener);
    };
  };
  const navigation = {
    isFocused: () => mockFocus.isFocused,
    addListener: (_event: string, listener: () => void) => subscribe(listener),
  };
  const useIsFocused = () =>
    useSyncExternalStore(subscribe, navigation.isFocused);
  return {
    __esModule: true,
    useNavigation: () => navigation,
    useIsFocused,
    useFocusEffect: (effect: () => (() => void) | undefined) => {
      useEffect(() => {
        let cleanUp = mockFocus.isFocused ? effect() : undefined;
        const stop = subscribe(() => {
          cleanUp?.();
          cleanUp = mockFocus.isFocused ? effect() : undefined;
        });
        return () => {
          stop();
          cleanUp?.();
        };
      }, [effect]);
    },
  };
});
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@libs/getPlatform', () => mockValue('iOS'));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {
    currentUser: {
      uid: 'me',
      metadata: {creationTime: new Date(2026, 0, 1).toUTCString()},
    },
  };
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  __esModule: true,
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@navigation/Navigation', () => mockNothing());
jest.mock('@libs/Navigation/Navigation', () => mockNothing());
jest.mock('@userActions/App', () => ({}));
jest.mock('@userActions/DrinkingSession', () => ({
  syncLocalLiveSessionData: () => undefined,
}));
jest.mock('@userActions/Session', () => ({
  setHasCheckedAutoLogin: () => undefined,
}));
jest.mock('@userActions/SessionFeed', () => ({
  fetchFeedPage: () => Promise.resolve(undefined),
  fetchSessionsPage: () => Promise.resolve(undefined),
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {end: () => undefined},
}));
jest.mock('@userActions/User', () => ({syncUserStatus: () => undefined}));

const mockUser = {profile: {display_name: 'Me'}, earliest_session_at: 1};
jest.mock('@hooks/useAppFocusEvent', () => mockNothing());
jest.mock('@hooks/useBottomTabBarHeight', () => mockValue(0));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUser,
}));
const mockPreferences = {feed_intro_seen_at: 1};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () =>
  mockValue({isFetchingOlderMonths: false, isLoading: false}),
);
jest.mock('@hooks/useExperimentExposure', () => mockNothing());
jest.mock('@hooks/useHomeStats', () => mockNothing());
jest.mock('@hooks/useLastSession', () => mockNothing());
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string) => key;
  return {__esModule: true, default: () => ({translate})};
});
jest.mock('@hooks/useNetwork', () => mockValue({isOffline: false}));
jest.mock('@hooks/useScrollToTopOnTabPress', () => mockNothing());
jest.mock('@hooks/useTheme', () => mockValue({}));
jest.mock('@hooks/useThemeStyles', () => {
  // Any style a component asks for.
  const styles = new Proxy(
    {},
    {get: () => ({height: 0, paddingHorizontal: 0, paddingVertical: 0})},
  );
  return {__esModule: true, default: () => styles};
});
jest.mock('@hooks/useStyleUtils', () => {
  const utils = new Proxy({}, {get: () => () => ({})});
  return {__esModule: true, default: () => utils};
});

const mockUsers = {};
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUsers,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
  PressableWithoutFeedback: () => null,
}));
jest.mock('@components/ScreenWrapper', () => mockPassThrough());
jest.mock('@components/Button', () => mockNothing());
jest.mock('@components/FeedIntro', () => mockNothing());
jest.mock('@components/FirstDrinkList', () => mockNothing());
jest.mock('@components/SessionFeed/JoinedFeedCard', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/Info/HomeBanner', () => ({
  __esModule: true,
  default: () => null,
  HomeBannerSkeleton: () => null,
}));
jest.mock('@components/Items/MonthlyOverviewCard', () => ({
  __esModule: true,
  default: () => null,
  MonthlyOverviewCardSkeleton: () => null,
}));
jest.mock('@components/FriendSuggestions/FriendSuggestionsRow', () =>
  mockNothing(),
);
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () =>
  mockNothing(),
);
jest.mock('@components/LateDrinksCard', () => mockNothing());
jest.mock('@components/LiveSessionCard', () => mockNothing());
jest.mock('@components/Nearby/NearbyCard', () => mockNothing());
jest.mock('@components/Nearby/NearbyHomeLine', () => mockNothing());
jest.mock('@components/NoSessionsInfo', () => mockNothing());
jest.mock('@components/NotificationCenter/NotificationBell', () =>
  mockNothing(),
);
jest.mock('@components/OfflineIndicator', () => mockNothing());
jest.mock('@components/ProfileImage', () => mockNothing());
jest.mock('@components/SessionInvitesCard', () => mockNothing());
jest.mock('@components/SessionsCalendar', () => mockNothing());
jest.mock('@components/SessionsCalendar/SessionsCalendarCompactSkeleton', () =>
  mockNothing(),
);
jest.mock('@components/StartSessionButtonAndPopover', () => mockNothing());
jest.mock('@components/SupporterBadge', () => ({
  SupporterBadgeForUser: () => null,
}));
jest.mock('@components/Text', () => mockPassThrough());
jest.mock('@components/TipJarPromptCard', () => mockNothing());
jest.mock('@screens/HomeScreenSkeleton', () => ({
  __esModule: true,
  default: () => {
    mockRenders.push('header skeleton');
    return null;
  },
}));

// The card of the live session reads the sessions too. When it begins to while
// Onyx still writes the new one, everybody is left without them for a moment
// (`useOnyx` keeps one answer for a key). Home then takes all of its content
// away and puts it up anew.
const mockWriting = {isOn: false, listeners: new Set<() => void>()};
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => {
  const {useSyncExternalStore} = jest.requireActual<typeof React>('react');
  const {default: useSessions} = jest.requireActual<{default: () => unknown}>(
    '@hooks/useCurrentUserDrinkingSessions',
  );
  const subscribe = (listener: () => void) => {
    mockWriting.listeners.add(listener);
    return () => mockWriting.listeners.delete(listener);
  };
  function useReadSessions() {
    const sessions = useSessions();
    const isWriting = useSyncExternalStore(subscribe, () => mockWriting.isOn);
    return isWriting ? undefined : sessions;
  }
  return {__esModule: true, default: useReadSessions};
});

// The last one: it loads the real hook, which has to find the mocks above.
jest.mock('@hooks/useNudge', () => {
  const {default: useNudge} = jest.requireActual<{
    default: (surface: string) => unknown;
  }>('@hooks/useNudge');
  function useCountedNudge(surface: string) {
    mockRenders.push(surface);
    return useNudge(surface);
  }
  return {__esModule: true, default: useCountedNudge};
});

const SESSIONS = Object.fromEntries(
  Array.from({length: 20}, (_item, index): [string, DrinkingSession] => {
    const start_time = NOW - (index + 3) * DAY;
    return [
      `s${index}`,
      {
        id: `s${index}`,
        type: CONST.SESSION.TYPES.LIVE,
        start_time,
        end_time: start_time + HOUR,
        ongoing: false,
      },
    ];
  }),
);

const LIVE: DrinkingSession = {
  id: 'tonight',
  type: CONST.SESSION.TYPES.LIVE,
  start_time: NOW,
  ongoing: true,
};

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

function setFocus(isFocused: boolean): void {
  act(() => {
    mockFocus.isFocused = isFocused;
    mockFocus.listeners.forEach(listener => listener());
  });
}

let history: PlusNudges | undefined;

/** What the ads have written down, and what was there of them to render. */
const takeRenders = () => {
  const counts: Record<string, number> = {};
  mockRenders.splice(0).forEach(name => {
    counts[name] = (counts[name] ?? 0) + 1;
  });
  return counts;
};

/** The ads' own renders. The feed itself does what it always did. */
const takeRendersOfPlus = () => {
  const {feed: _feed, ...ofPlus} = takeRenders();
  return ofPlus;
};

const addSession = (session: DrinkingSession) =>
  Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: {tonight: session}});

const setWriting = (isOn: boolean) => {
  mockWriting.isOn = isOn;
  mockWriting.listeners.forEach(listener => listener());
};

const pressPlus = () =>
  change(() =>
    Onyx.merge(ONYXKEYS.MODAL, {
      isVisible: true,
      willAlertModalBecomeVisible: true,
    }),
  );

/** Whether that happens as a session starts. */
let isHomeRebuilt = false;

/** `StartSessionButtonAndPopover`, up to where the session is there. */
async function tapLive(): Promise<void> {
  await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, 'Starting'));
  await change(() => {
    setWriting(isHomeRebuilt);
    addSession(LIVE);
    Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, LIVE);
  });
  await change(() => setWriting(false));
}

/** The session's screen slides over Home, and the menu under it closes. */
async function openSession(): Promise<void> {
  setFocus(false);
  await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: true}));
  await change(() =>
    Onyx.merge(ONYXKEYS.MODAL, {willAlertModalBecomeVisible: false}),
  );
  await pass(500);
  await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null));
}

async function addDrink(ts: number): Promise<void> {
  const drinks = {[ts]: {beer: 1}};
  await change(() => {
    Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {drinks});
    addSession({...LIVE, drinks});
  });
}

const readAds = () => ({
  card: screen.queryAllByTestId('plus-home-card').length,
  feed: screen.queryAllByTestId('feed-ad').length,
});

/** The rows of the list, top to bottom, as whoever looks at Home sees them. */
const readRows = () =>
  screen
    .getByTestId('list')
    .findAll(
      ({type, props}: ReactTestInstance) =>
        typeof type === 'string' &&
        ['feed-ad', 'feed-session', 'plus-home-card'].includes(
          String((props as {testID?: string}).testID),
        ),
    )
    .map(({props}) => String((props as {testID?: string}).testID));

async function renderHome(isPlanOn: boolean): Promise<void> {
  await change(() =>
    Onyx.set(ONYXKEYS.CONFIG, {
      app_settings: {},
      maintenance: {maintenance_mode: false},
      feature_flags: {KIROKU_PLUS: isPlanOn, SESSION_FEED: true},
    }),
  );
  const props = {
    route: {params: undefined},
    navigation: {},
  } as unknown as React.ComponentProps<typeof HomeScreen>;
  // eslint-disable-next-line react/jsx-props-no-spreading
  const home = <HomeScreen {...props} />;
  render(<PlusFullScreenHost>{home}</PlusFullScreenHost>);
  await pass(0);
}

async function openHome(isPlanOn: boolean): Promise<void> {
  await renderHome(isPlanOn);
  // The feed has to know where it starts before an ad can go below the screen.
  act(() => {
    const gap = screen.getByTestId('session-feed-gap');
    (gap.props as {onLayout: (event: unknown) => void}).onLayout({
      nativeEvent: {layout: {x: 0, y: 500, width: 375, height: 16}},
    });
  });
  await pass(1000);
  // To another screen and back, which is when the card on Home may come.
  setFocus(false);
  await pass(1000);
  setFocus(true);
  await pass(1000);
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
  FeatureFlags.setAccountID(ME);
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.USER_DATA_HYDRATED]: true,
    [ONYXKEYS.PREFERENCES]: mockPreferences,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: SESSIONS},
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
  jest.useRealTimers();
});

/** From the tap on "Live" until just before Home is back in front. */
const LOGGING: Array<[string, () => Promise<void>]> = [
  ['the tap', tapLive],
  ["the session's screen", openSession],
  [
    'two drinks',
    async () => {
      await addDrink(NOW + 1000);
      await addDrink(NOW + 2000);
    },
  ],
  ['a minute', () => pass(60 * 1000)],
];

describe.each([
  ['keeps its content', false],
  ['puts all of its content up anew', true],
])('as a session starts and Home %s', (_name, isRebuilt) => {
  beforeEach(() => {
    isHomeRebuilt = isRebuilt;
  });

  it('the ads have nothing to do until Home is looked at again', async () => {
    await openHome(true);
    expect(readAds()).toEqual({card: 1, feed: 2});
    const rows = readRows();
    const sessionsOnly = rows.filter(row => row === 'feed-session');
    const written = history;
    takeRenders();

    await pressPlus();
    expect(takeRendersOfPlus()).toEqual({});
    for (const [step, go] of LOGGING) {
      // eslint-disable-next-line no-await-in-loop -- one after the other
      await go();
      expect([step, takeRendersOfPlus()]).toEqual([step, {}]);
    }
    // What Home takes away it brings back without them.
    expect(readRows()).toEqual(isRebuilt ? sessionsOnly : rows);
    expect(history).toBe(written);

    // Gone in the render that Home comes back in, and that's all that happens.
    setFocus(true);
    expect(readRows()).toEqual(sessionsOnly);
    await pass(0);
    takeRenders();
    await change(() => Onyx.merge(ONYXKEYS.MODAL, {isVisible: false}));
    await pass(5000);
    expect(readRows()).toEqual(sessionsOnly);
    expect(takeRenders()).toEqual({});
  });

  // What the feed renders by itself was counted with Home and the feed as they
  // were before Kiroku Plus.
  // Home that puts its content up anew shows its skeletons meanwhile, and
  // fading them out takes the feed two more.
  it('everything is as it was, with the plan off', async () => {
    await openHome(false);
    expect(readAds()).toEqual({card: 0, feed: 0});
    // Nothing decides on ads for the feed, not even once.
    expect(takeRenders()).not.toHaveProperty('FEED_CARD');

    await pressPlus();
    expect(takeRenders()).toEqual({});
    const counts: unknown[] = [];
    for (const [step, go] of LOGGING) {
      // eslint-disable-next-line no-await-in-loop -- one after the other
      await go();
      counts.push([step, takeRenders()]);
    }
    expect(counts).toEqual([
      ['the tap', {feed: isRebuilt ? 6 : 2}],
      ["the session's screen", {feed: 2}],
      ['two drinks', {feed: 2}],
      ['a minute', {}],
    ]);
    setFocus(true);
    expect(takeRenders().feed).toBe(1);
  });
});

it('keeps its header while the sessions are gone for a moment', async () => {
  isHomeRebuilt = true;
  await openHome(false);
  takeRenders();
  await tapLive();
  const renders = takeRenders();
  // More than the two of a start that leaves the content in place.
  expect(renders.feed).toBeGreaterThan(2);
  expect(renders).not.toHaveProperty('header skeleton');
});

it('brings the ads back once the session was called off', async () => {
  isHomeRebuilt = true;
  await openHome(true);
  await pressPlus();
  await tapLive();
  await openSession();
  await change(() => {
    Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
    Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: {tonight: null}});
  });
  expect(readAds()).toEqual({card: 0, feed: 0});
  setFocus(true);
  expect(readAds()).toEqual({card: 1, feed: 2});
});

it('takes the ads away for a session that began on another phone', async () => {
  await openHome(true);
  await change(() => {
    addSession(LIVE);
    Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, LIVE);
  });
  expect(readAds()).toEqual({card: 0, feed: 0});
});

it('keeps the ads when no session came of the tap', async () => {
  await openHome(true);
  await pressPlus();
  await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, 'Starting'));
  await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null));
  await pass(1000);
  expect(readAds()).toEqual({card: 1, feed: 2});
});

// "Signing you in" covers Home the way "Starting" does, and nothing comes after it
// that would count as another look at Home.
it('has the card there as soon as signing in no longer covers Home', async () => {
  await change(() => Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, 'Signing you in'));
  await renderHome(true);
  await pass(1000);
  expect(readAds().card).toBe(0);
  act(() => {
    Onyx.merge(ONYXKEYS.APP_LOADING_TEXT, null);
  });
  await pass(0);
  expect(readAds().card).toBe(1);
});

it('begins a visit of its own for whoever signs in next', async () => {
  await openHome(true);
  const {visitNo} = HomeLook.getLook();
  cleanup();
  expect(HomeLook.isHomeInFront()).toBe(false);
  await renderHome(true);
  expect(HomeLook.getLook().visitNo).toBe(visitNo + 1);
});
