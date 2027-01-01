/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * What the app shows after a deep link, a `navigate`, a `goBack` or a
 * dismissed modal.
 *
 * Runs the real `Navigation` helpers, linking config and React Navigation
 * container. The navigators are built from the linking config with empty
 * screens, nested the way AuthScreens nests them.
 */
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import type * as ReactNavigation from '@react-navigation/native';
import {NavigationContainer, useRoute} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import {act, render} from '@testing-library/react-native';
import React, {useEffect} from 'react';
import type {ComponentType} from 'react';
import {Dimensions, Linking} from 'react-native';
import useIsStillInFront from '@hooks/useIsStillInFront';
import linkingConfig from '@libs/Navigation/linkingConfig';
import config from '@libs/Navigation/linkingConfig/config';
import Navigation, {navigationRef} from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {DateString} from '@src/types/onyx/OnyxCommon';

// `@react-navigation/elements` names an export the installed version lacks.
// Metro and webpack leave it undefined; Bun refuses to link the import.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
  NavigationProvider: undefined,
}));

// The stack's cards drop their animation listeners when they unmount, which
// needs a subscription the shared mock doesn't return.
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => ({
  __esModule: true,
  default: class {
    addListener = () => ({remove: () => {}});
  },
}));

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {hmmm: jest.fn(), info: jest.fn(), warn: jest.fn()},
}));

type ScreenMap = Record<string, unknown>;

const NAVIGATOR_NAMES = Object.values(NAVIGATORS) as string[];
const TABS = NAVIGATORS.BOTTOM_TAB_NAVIGATOR;
const MODAL = NAVIGATORS.RIGHT_MODAL_NAVIGATOR;

const NO_HEADER = {headerShown: false};

const FRIEND = 'friend-1';
const DAY = '2024-01-15' as DateString;
const NEXT_DAY = '2024-01-16' as DateString;
const SESSION = 'session-1';
const GROUP = 'group-1';

/** The screens the linking config lists under a navigator. */
function screensOf(entry: unknown): ScreenMap {
  return (entry as {screens?: ScreenMap}).screens ?? {};
}

/** What `useIsStillInFront` gave each screen, by its name. */
let isInFront: Record<string, () => boolean> = {};

function EmptyScreen() {
  const {name} = useRoute();
  const isStillInFront = useIsStillInFront();
  useEffect(() => {
    isInFront[name] = isStillInFront;
  }, [name, isStillInFront]);
  return null;
}

/** A stack of what the config lists, with a stack inside for a nested list. */
function createStackOf(screens: ScreenMap): ComponentType {
  const Stack = createStackNavigator();
  const entries = Object.entries(screens).map(
    ([name, entry]) =>
      [
        name,
        Object.keys(screensOf(entry)).length > 0
          ? createStackOf(screensOf(entry))
          : EmptyScreen,
      ] as const,
  );
  function TestStack() {
    return (
      <Stack.Navigator screenOptions={NO_HEADER}>
        {entries.map(([name, component]) => (
          <Stack.Screen key={name} name={name} component={component} />
        ))}
      </Stack.Navigator>
    );
  }
  return TestStack;
}

function createTabs(screens: ScreenMap): ComponentType {
  const Tab = createBottomTabNavigator();
  function TestTabs() {
    return (
      <Tab.Navigator
        initialRouteName={SCREENS.HOME}
        screenOptions={NO_HEADER}
        tabBar={() => null}>
        {Object.keys(screens).map(name => (
          <Tab.Screen key={name} name={name} component={EmptyScreen} />
        ))}
      </Tab.Navigator>
    );
  }
  return TestTabs;
}

// The public screens have no place in the signed-in stack.
const PUBLIC_SCREENS: string[] = [
  SCREENS.INITIAL,
  SCREENS.AUTH,
  SCREENS.FORGOT_PASSWORD,
  SCREENS.FORCE_UPDATE,
];

const ROOT_SCREENS = Object.entries((config?.screens ?? {}) as ScreenMap)
  .filter(([name]) => !PUBLIC_SCREENS.includes(name))
  // The tabs come first in AuthScreens, which makes them the initial route.
  .sort(([a], [b]) => Number(b === TABS) - Number(a === TABS))
  .map(([name, entry]) => {
    if (name === TABS) {
      return [name, createTabs(screensOf(entry))] as const;
    }
    return [
      name,
      NAVIGATOR_NAMES.includes(name)
        ? createStackOf(screensOf(entry))
        : EmptyScreen,
    ] as const;
  });

const RootStack = createStackNavigator();

const mockUnhandledAction = jest.fn();
let sendUrl: (url: string) => void = () => {};

/** Opens the app from a link, or from its icon when there is no path. */
async function open(path?: string) {
  render(
    <NavigationContainer
      ref={navigationRef}
      onUnhandledAction={mockUnhandledAction}
      linking={{
        ...linkingConfig,
        getInitialURL: () =>
          path === undefined ? null : `${CONST.DEEPLINK_BASE_URL}${path}`,
      }}>
      <RootStack.Navigator screenOptions={NO_HEADER}>
        {ROOT_SCREENS.map(([name, component]) => (
          <RootStack.Screen key={name} name={name} component={component} />
        ))}
      </RootStack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => {});
}

/** Runs a navigation call and lets the navigators it opens mount. */
async function go(...calls: Array<() => void>) {
  for (const call of calls) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => call());
  }
}

const navigate = (route: Route) => go(() => Navigation.navigate(route));

type StateLike =
  | ReactNavigation.NavigationState
  | ReactNavigation.PartialState<ReactNavigation.NavigationState>;
type RouteLike = StateLike['routes'][number];

function describeRoute(route: RouteLike): string {
  const {name, state} = route;
  if (state?.type === 'tab') {
    return `${name}(${describeRoute(state.routes[state.index ?? 0])})`;
  }
  if (state) {
    return `${name}[${state.routes.map(describeRoute).join(', ')}]`;
  }
  const params = Object.values(route.params ?? {});
  return params.length > 0 ? `${name}:${params.join(':')}` : name;
}

/**
 * The root stack, bottom to top. `()` holds the selected tab, `[]` a nested
 * stack, `:` the params of a screen.
 */
function shown(): string[] {
  const state = navigationRef.getRootState();
  expect(state.index).toBe(state.routes.length - 1);
  return state.routes.map(describeRoute);
}

const HOME = `${TABS}(${SCREENS.HOME})`;
const FRIENDS = `${TABS}(${SCREENS.SOCIAL.ROOT})`;
const STATISTICS = `${TABS}(${SCREENS.STATISTICS.ROOT})`;
const SETTINGS = `${TABS}(${SCREENS.SETTINGS.ROOT})`;
const DAY_OVERVIEW = `${NAVIGATORS.DAY_OVERVIEW_NAVIGATOR}[${SCREENS.DAY_OVERVIEW.ROOT}:${FRIEND}:${DAY}]`;
const JOIN = `${SCREENS.SHARED_SESSION_JOIN}:K7QX2M`;
const NEARBY = `${SCREENS.NEARBY_MATCH}:${FRIEND}`;

const inSettings = (...screens: string[]) =>
  `${SCREENS.RIGHT_MODAL.SETTINGS}[${screens.join(', ')}]`;
const inProfile = (...screens: string[]) =>
  `${SCREENS.RIGHT_MODAL.PROFILE}[${screens.join(', ')}]`;
const inSession = (...screens: string[]) =>
  `${SCREENS.RIGHT_MODAL.DRINKING_SESSION}[${screens.join(', ')}]`;
const inGroup = (...screens: string[]) =>
  `${SCREENS.RIGHT_MODAL.GROUP}[${screens.map(screen => `${screen}:${GROUP}`).join(', ')}]`;
const NOTIFICATIONS = `${SCREENS.RIGHT_MODAL.NOTIFICATION_CENTER}[${SCREENS.NOTIFICATION_CENTER.ROOT}]`;
const modal = (...flows: string[]) => `${MODAL}[${flows.join(', ')}]`;

beforeEach(() => {
  isInFront = {};
  mockUnhandledAction.mockClear();
  jest.spyOn(Linking, 'addEventListener').mockImplementation(((
    type: string,
    listener: (event: unknown) => void,
  ) => {
    sendUrl = url => listener({url});
    return {remove: () => {}};
  }) as typeof Linking.addEventListener);
});

afterEach(() => {
  // An action no navigator took is a console error in development.
  expect(mockUnhandledAction).not.toHaveBeenCalled();
});

const LINKS: Array<[path: string, expected: string[]]> = [
  ['home', [HOME]],
  ['social', [FRIENDS]],
  [
    'social?tab=friendRequests',
    [`${TABS}(${SCREENS.SOCIAL.ROOT}:friendRequests)`],
  ],
  ['statistics', [STATISTICS]],
  ['settings', [SETTINGS]],
  [
    'settings/account',
    [HOME, modal(inSettings(SCREENS.SETTINGS.ACCOUNT.ROOT))],
  ],
  [
    `profile/${FRIEND}`,
    [HOME, modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`))],
  ],
  ['notifications', [HOME, modal(NOTIFICATIONS)]],
  [
    'settings/privacy/nearby-friends',
    [HOME, modal(inSettings(SCREENS.SETTINGS.PRIVACY.NEARBY_FRIENDS))],
  ],
  [`nearby/${FRIEND}`, [HOME, NEARBY]],
  [
    `drinking-session/${SESSION}/live`,
    [HOME, modal(inSession(`${SCREENS.DRINKING_SESSION.LIVE}:${SESSION}`))],
  ],
  ['s/K7QX2M', [HOME, JOIN]],
  ['add/abcd234567', [HOME, `${SCREENS.ADD_FRIEND}:abcd234567`]],
  ['join', [HOME, SCREENS.SHARED_SESSION_JOIN_CODE]],
  [
    `session-invite/${SESSION}`,
    [HOME, `${SCREENS.SHARED_SESSION_INVITE_ACCEPT}:${SESSION}`],
  ],
  ['g/abcd234567', [HOME, `${SCREENS.GROUP_JOIN}:abcd234567`]],
  [`groups/${GROUP}/invited`, [HOME, `${SCREENS.GROUP_INVITED}:${GROUP}`]],
  [`groups/${GROUP}`, [HOME, modal(inGroup(SCREENS.GROUP.ROOT))]],
  ['recap', [HOME, SCREENS.RECAP]],
  [`recap/preview/${SESSION}`, [HOME, `${SCREENS.RECAP_PREVIEW}:${SESSION}`]],
  [`day-overview/${FRIEND}/${DAY}`, [HOME, DAY_OVERVIEW]],
  [
    `sessions-calendar/${FRIEND}?monthYear=2024-01`,
    [
      HOME,
      `${NAVIGATORS.SESSIONS_CALENDAR_NAVIGATOR}[${SCREENS.SESSIONS_CALENDAR.FULLSCREEN}:${FRIEND}:2024-01]`,
    ],
  ],
  [
    'onboarding/terms',
    [
      HOME,
      `${NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR}[${SCREENS.ONBOARDING.TERMS}]`,
    ],
  ],
  [
    'onboarding/display-name',
    [
      HOME,
      `${NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR}[${SCREENS.ONBOARDING.TERMS}, ${SCREENS.ONBOARDING.DISPLAY_NAME}]`,
    ],
  ],
  ['no/such/page', [HOME, SCREENS.NOT_FOUND]],
];

describe('opening the app', () => {
  it('shows Home when there is no link', async () => {
    await open();
    expect(shown()).toEqual([HOME]);
  });

  it('shows Home for the bare address', async () => {
    await open('');
    expect(shown()).toEqual([HOME]);
  });

  it.each(LINKS)('from /%s', async (path, expected) => {
    await open(path);
    expect(shown()).toEqual(expected);
    expect(Navigation.getActiveRoute()).toBe(path);
  });

  it.each(LINKS)(
    'goes to /%s with navigate as well',
    async (path, expected) => {
      await open();
      await navigate(path as Route);
      expect(shown()).toEqual(expected);
    },
  );
});

describe('a link tapped while the app is open', () => {
  it('opens a modal over the tab the user is on', async () => {
    await open('social');
    await go(() => sendUrl(`${CONST.DEEPLINK_BASE_URL}profile/${FRIEND}`));
    expect(shown()).toEqual([
      FRIENDS,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
    ]);
  });

  it('opens a root screen over the tab the user is on', async () => {
    await open('social');
    await go(() => sendUrl('https://app.kiroku.cz/s/K7QX2M'));
    expect(shown()).toEqual([FRIENDS, JOIN]);
  });
});

describe('navigate to a tab', () => {
  it('switches from another tab', async () => {
    await open();
    await navigate(ROUTES.STATISTICS);
    expect(shown()).toEqual([STATISTICS]);
    await navigate(ROUTES.HOME);
    expect(shown()).toEqual([HOME]);
  });

  it('keeps the tab when it is the current one', async () => {
    await open('statistics');
    await navigate(ROUTES.STATISTICS);
    expect(shown()).toEqual([STATISTICS]);
  });

  it('closes the right modal', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.STATISTICS);
    expect(shown()).toEqual([STATISTICS]);
  });

  it('closes a root screen, also one the app was opened on', async () => {
    await open('add/abcd234567');
    await navigate(ROUTES.SOCIAL_TAB.getRoute('friendList'));
    expect(shown()).toEqual([`${TABS}(${SCREENS.SOCIAL.ROOT}:friendList)`]);
  });

  it('closes everything on top when several screens are', async () => {
    await open('social');
    await navigate(ROUTES.DAY_OVERVIEW.getRoute(FRIEND, DAY));
    await navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION));
    await navigate(ROUTES.SOCIAL);
    expect(shown()).toEqual([FRIENDS]);
  });

  it('can be followed by a modal right away', async () => {
    await open('add/abcd234567');
    await go(() => {
      Navigation.navigate(ROUTES.SOCIAL_TAB.getRoute('friendList'));
      Navigation.navigate(ROUTES.PROFILE.getRoute(FRIEND));
    });
    expect(shown()).toEqual([
      `${TABS}(${SCREENS.SOCIAL.ROOT}:friendList)`,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
    ]);
  });
});

// The web app shows the phone layout in any window, so a wide one changes
// nothing about the navigation.
describe('in a wide browser window', () => {
  let getDimensions: jest.SpyInstance;

  beforeEach(() => {
    const size = {...Dimensions.get('window'), width: 1400, height: 900};
    getDimensions = jest.spyOn(Dimensions, 'get').mockReturnValue(size);
  });

  afterEach(() => getDimensions.mockRestore());

  // The browser's back button drops a state with a root screen nobody
  // registered, and stays where it is.
  it.each(LINKS)('reads /%s as screens the root stack has', path => {
    const state = linkingConfig.getStateFromPath?.(path, linkingConfig.config);
    const rootNames: string[] = ROOT_SCREENS.map(([name]) => name);
    expect(state?.routes.length).toBeGreaterThan(0);
    state?.routes.forEach(({name}) => expect(rootNames).toContain(name));
  });

  it.each([
    ['/', HOME],
    [ROUTES.SOCIAL, FRIENDS],
    [ROUTES.STATISTICS, STATISTICS],
    [ROUTES.SETTINGS, SETTINGS],
  ])(
    'switches to the tab at %s and closes what is over it',
    async (path, tab) => {
      await open('s/K7QX2M');
      await navigate(ROUTES.PROFILE.getRoute(FRIEND));
      await navigate(path as Route);
      expect(shown()).toEqual([tab]);
    },
  );
});

describe('navigate within the right modal', () => {
  it('pushes a screen of the same flow', async () => {
    await open('settings');
    await navigate(ROUTES.SETTINGS_ACCOUNT);
    await navigate(ROUTES.SETTINGS_TIMEZONE);
    expect(shown()).toEqual([
      SETTINGS,
      modal(
        inSettings(
          SCREENS.SETTINGS.ACCOUNT.ROOT,
          SCREENS.SETTINGS.ACCOUNT.TIMEZONE,
        ),
      ),
    ]);
  });

  it('puts another flow on top of the current one', async () => {
    await open();
    await navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION, FRIEND));
    await navigate(ROUTES.PROFILE.getRoute(FRIEND));
    expect(shown()).toEqual([
      HOME,
      modal(
        inSession(`${SCREENS.DRINKING_SESSION.SUMMARY}:${SESSION}:${FRIEND}`),
        inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`),
      ),
    ]);
  });

  it('stays when the screen is already open', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.PROFILE.getRoute(FRIEND));
    expect(shown()).toEqual([
      HOME,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
    ]);
  });

  it('shows the other profile in place of the current one', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.PROFILE.getRoute('friend-2'));
    expect(shown()).toEqual([
      HOME,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:friend-2`)),
    ]);
  });

  it('reopens a profile from the friends of another one', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.PROFILE_FRIENDS_FRIENDS.getRoute(FRIEND));
    await navigate(ROUTES.PROFILE.getRoute(FRIEND));
    expect(shown()).toEqual([
      HOME,
      modal(
        inProfile(
          `${SCREENS.PROFILE.ROOT}:${FRIEND}`,
          `${SCREENS.PROFILE.FRIENDS_FRIENDS}:${FRIEND}`,
          `${SCREENS.PROFILE.ROOT}:${FRIEND}`,
        ),
      ),
    ]);
  });

  it('replaces the live session with its summary for an UP navigation', async () => {
    await open(`drinking-session/${SESSION}/live`);
    await go(() =>
      Navigation.navigate(
        ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION),
        CONST.NAVIGATION.TYPE.UP,
      ),
    );
    expect(shown()).toEqual([
      HOME,
      modal(inSession(`${SCREENS.DRINKING_SESSION.SUMMARY}:${SESSION}`)),
    ]);
  });
});

describe('navigate from a root screen', () => {
  it('opens the right modal over it', async () => {
    await open(`day-overview/${FRIEND}/${DAY}`);
    await navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION));
    expect(shown()).toEqual([
      HOME,
      DAY_OVERVIEW,
      modal(inSession(`${SCREENS.DRINKING_SESSION.SUMMARY}:${SESSION}`)),
    ]);
  });

  it('opens a root screen over the right modal', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.DAY_OVERVIEW.getRoute(FRIEND, DAY));
    expect(shown()).toEqual([
      HOME,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
      DAY_OVERVIEW,
    ]);
  });
});

describe('leaving the morning recap', () => {
  const live = inSession(`${SCREENS.DRINKING_SESSION.LIVE}:${SESSION}`);

  it('leads back to where the user was', async () => {
    await open('social');
    await navigate(ROUTES.RECAP);
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([FRIENDS]);
  });

  it('leads back to the live session it opened over', async () => {
    await open(`drinking-session/${SESSION}/live`);
    await navigate(ROUTES.RECAP);
    expect(shown()).toEqual([HOME, modal(live), SCREENS.RECAP]);
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([HOME, modal(live)]);
  });

  it('leads Home when the app was opened on it', async () => {
    await open('recap');
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([HOME]);
  });

  it.each<[string, string]>([
    ['another tab', 'social'],
    ['the live session', `drinking-session/${SESSION}/live`],
    ['a page of the settings', 'settings/account'],
    ['another root screen', `groups/${GROUP}/invited`],
  ])('leads Home from over %s once the night is saved', async (_, path) => {
    await open(path);
    await navigate(ROUTES.RECAP);
    await go(() => Navigation.resetToHome());
    expect(shown()).toEqual([HOME]);
  });

  it('opens the ended session over Home', async () => {
    await open(`drinking-session/${SESSION}/live`);
    await navigate(ROUTES.RECAP);
    await go(() => {
      Navigation.resetToHome();
      Navigation.navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION));
    });
    expect(shown()).toEqual([
      HOME,
      modal(inSession(`${SCREENS.DRINKING_SESSION.SUMMARY}:${SESSION}`)),
    ]);
  });
});

describe('navigate to the screen in front', () => {
  const dayOverview = ROUTES.DAY_OVERVIEW.getRoute(FRIEND, DAY);
  const profile = ROUTES.PROFILE.getRoute(FRIEND);

  it.each([
    ['a screen in its own navigator', dayOverview, DAY_OVERVIEW],
    ['a root screen with params', 's/K7QX2M', JOIN],
    [
      'a root screen without params',
      ROUTES.SHARED_SESSION_JOIN_CODE,
      SCREENS.SHARED_SESSION_JOIN_CODE,
    ],
    ['a modal', profile, modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`))],
  ])('keeps one copy of %s', async (_, path, screen) => {
    await open('social');
    await navigate(path as Route);
    await navigate(path as Route);
    expect(shown()).toEqual([FRIENDS, screen]);
  });

  it.each([
    ['a screen in its own navigator', dayOverview, DAY_OVERVIEW],
    ['a modal', profile, modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`))],
  ])('keeps one copy of %s for two calls at once', async (_, path, screen) => {
    await open('social');
    await go(() => {
      Navigation.navigate(path);
      Navigation.navigate(path);
    });
    expect(shown()).toEqual([FRIENDS, screen]);
  });

  it('opens the later of two modal screens asked for at once', async () => {
    await open();
    await go(() => {
      Navigation.navigate(ROUTES.SETTINGS_ACCOUNT);
      Navigation.navigate(profile);
    });
    expect(shown()).toEqual([
      HOME,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
    ]);
  });

  it('opens one modal screen over another a frame later, as joining does', async () => {
    await open();
    const live = `${SCREENS.DRINKING_SESSION.LIVE}:${SESSION}`;
    await go(() => {
      Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(SESSION));
    });
    await go(() => {
      Navigation.navigate(ROUTES.DRINKING_SESSION_CLAIM.getRoute(SESSION));
    });
    expect(shown()).toEqual([
      HOME,
      modal(inSession(live, `${SCREENS.DRINKING_SESSION.CLAIM}:${SESSION}`)),
    ]);
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([HOME, modal(inSession(live))]);
  });

  it('opens the same screen for something else', async () => {
    await open(dayOverview);
    await navigate(ROUTES.DAY_OVERVIEW.getRoute(FRIEND, NEXT_DAY));
    expect(shown()).toEqual([
      HOME,
      DAY_OVERVIEW,
      DAY_OVERVIEW.replace(DAY, NEXT_DAY),
    ]);
  });

  it('opens a screen again when another one covers it', async () => {
    await open(dayOverview);
    await navigate(profile);
    await navigate(dayOverview);
    expect(shown()).toEqual([
      HOME,
      DAY_OVERVIEW,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
      DAY_OVERVIEW,
    ]);
  });
});

describe('goBack', () => {
  it('goes to the fallback from the first screen of a modal', async () => {
    await open('settings/timezone-select');
    await go(() => Navigation.goBack(ROUTES.SETTINGS_TIMEZONE));
    expect(shown()).toEqual([
      HOME,
      modal(inSettings(SCREENS.SETTINGS.ACCOUNT.TIMEZONE)),
    ]);
  });

  // docs/whats-new.md, 7. The notes of every version, which a line in the
  // notification list can open too.
  it.each([
    [
      'the address bar',
      async () => open('settings/about/whats-new'),
      modal(inSettings(SCREENS.SETTINGS.ABOUT)),
    ],
    [
      'About',
      async () => {
        await open('settings/about');
        await navigate(ROUTES.SETTINGS_WHATS_NEW);
      },
      modal(inSettings(SCREENS.SETTINGS.ABOUT)),
    ],
    [
      'the notification list',
      async () => {
        await open('notifications');
        await navigate(ROUTES.SETTINGS_WHATS_NEW);
      },
      modal(NOTIFICATIONS),
    ],
  ])(
    "returns from What's new, opened from %s, to where it belongs",
    async (_, arrive, below) => {
      await arrive();
      expect(Navigation.getActiveRoute()).toContain(ROUTES.SETTINGS_WHATS_NEW);
      await go(() => Navigation.goBack(ROUTES.SETTINGS_ABOUT));
      expect(shown()).toEqual([HOME, below]);
    },
  );

  it('goes Home from the first screen of a modal', async () => {
    await open('settings/account');
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([HOME]);
  });

  it('has nowhere to go right after a start', async () => {
    await open();
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([HOME]);
  });

  it('closes the modal from its first screen without a fallback', async () => {
    await open('settings/timezone-select');
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([HOME]);
  });

  it('pops one screen, whatever the fallback, when there is one below', async () => {
    await open('settings/account');
    await navigate(ROUTES.SETTINGS_TIMEZONE_SELECT);
    await go(() => Navigation.goBack(ROUTES.SETTINGS_TIMEZONE));
    expect(shown()).toEqual([
      HOME,
      modal(inSettings(SCREENS.SETTINGS.ACCOUNT.ROOT)),
    ]);
  });

  it('returns to the flow below instead of the fallback', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.SETTINGS_TIMEZONE_SELECT);
    await go(() => Navigation.goBack(ROUTES.SETTINGS_TIMEZONE));
    expect(shown()).toEqual([
      HOME,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
    ]);
  });

  it('returns from a modal to the root screen below', async () => {
    await open(`day-overview/${FRIEND}/${DAY}`);
    await navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION));
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([HOME, DAY_OVERVIEW]);
  });

  it.each([
    's/K7QX2M',
    'no/such/page',
    `session-invite/${SESSION}`,
    `nearby/${FRIEND}`,
  ])('returns Home from /%s, which passes Home as the fallback', async path => {
    await open(path);
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([HOME]);
  });

  it('returns to the tab the root screen was opened from', async () => {
    await open('social');
    await navigate(ROUTES.SHARED_SESSION_JOIN.getRoute('K7QX2M'));
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([FRIENDS]);
  });

  // "Not now" and "Done" on the screen of a friend nearby.
  it.each([
    ['a tab', 'social', [FRIENDS]],
    ['the notification list', 'notifications', [HOME, modal(NOTIFICATIONS)]],
    [
      'another friend nearby',
      'nearby/friend-2',
      [HOME, NEARBY.replace(FRIEND, 'friend-2')],
    ],
    [
      'a session',
      `drinking-session/${SESSION}/live`,
      [HOME, modal(inSession(`${SCREENS.DRINKING_SESSION.LIVE}:${SESSION}`))],
    ],
  ])(
    'closes only the screen of a friend nearby, over %s',
    async (_, path, below) => {
      await open(path);
      await navigate(ROUTES.NEARBY_MATCH.getRoute(FRIEND));
      expect(shown()).toEqual([...below, NEARBY]);
      await go(() => Navigation.goBack(ROUTES.HOME));
      expect(shown()).toEqual(below);
    },
  );

  it('goes Home from another tab, and stays there', async () => {
    await open('statistics');
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([HOME]);
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([HOME]);
  });
});

describe('closing modals', () => {
  it('dismissModal closes the whole right modal', async () => {
    await open('social');
    await navigate(ROUTES.PROFILE.getRoute(FRIEND));
    await navigate(ROUTES.SETTINGS_ACCOUNT);
    await navigate(ROUTES.SETTINGS_TIMEZONE);
    await go(() => Navigation.dismissModal());
    expect(shown()).toEqual([FRIENDS]);
  });

  it.each([
    ['onboarding', 'onboarding/display-name'],
    ['the not found screen', 'no/such/page'],
  ])('dismissModal closes %s', async (_, path) => {
    await open(path);
    await go(() => Navigation.dismissModal());
    expect(shown()).toEqual([HOME]);
  });

  it('dismissModal has nothing to close right after a start', async () => {
    await open();
    await go(() => Navigation.dismissModal());
    expect(shown()).toEqual([HOME]);
  });

  it('dismissModal leaves a screen that is no modal', async () => {
    await open('s/K7QX2M');
    await go(() => Navigation.dismissModal());
    expect(shown()).toEqual([HOME, JOIN]);
  });

  it('popModalFlow closes the top flow only', async () => {
    await open(`profile/${FRIEND}`);
    await navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION, FRIEND));
    await go(() => Navigation.popModalFlow());
    expect(shown()).toEqual([
      HOME,
      modal(inProfile(`${SCREENS.PROFILE.ROOT}:${FRIEND}`)),
    ]);
    await go(() => Navigation.popModalFlow());
    expect(shown()).toEqual([HOME]);
  });

  it('popModalFlow returns from a summary to the notification list', async () => {
    await open();
    await navigate(ROUTES.NOTIFICATION_CENTER);
    expect(Navigation.getModalFlowBeneath()).toBeUndefined();
    await navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION));
    expect(shown()).toEqual([
      HOME,
      modal(
        NOTIFICATIONS,
        inSession(`${SCREENS.DRINKING_SESSION.SUMMARY}:${SESSION}`),
      ),
    ]);
    expect(Navigation.getModalFlowBeneath()).toBe(
      SCREENS.RIGHT_MODAL.NOTIFICATION_CENTER,
    );
    await go(() => Navigation.popModalFlow());
    expect(shown()).toEqual([HOME, modal(NOTIFICATIONS)]);
  });

  it('resetToHome closes everything over Home', async () => {
    await open('s/K7QX2M');
    await navigate(ROUTES.PROFILE.getRoute(FRIEND));
    await go(() => Navigation.resetToHome());
    expect(shown()).toEqual([HOME]);
  });

  it('resetToHome selects Home when another tab is below', async () => {
    await open('social');
    await navigate(ROUTES.DAY_OVERVIEW.getRoute(FRIEND, DAY));
    await go(() => Navigation.resetToHome());
    expect(shown()).toEqual([HOME]);
  });

  it('resetToHome selects Home from another tab with nothing over it', async () => {
    await open('statistics');
    await go(() => Navigation.resetToHome());
    expect(shown()).toEqual([HOME]);
  });
});

describe('groups', () => {
  const INVITED = `${SCREENS.GROUP_INVITED}:${GROUP}`;
  const PAGE = modal(inGroup(SCREENS.GROUP.ROOT));
  // What the join screen does once the user is in.
  const openJoined = () => {
    Navigation.popToTabs();
    Navigation.navigate(ROUTES.GROUP.getRoute(GROUP));
  };

  it('a joined one opens over the tab the invite was opened from', async () => {
    await open('social');
    await navigate(ROUTES.GROUP_INVITED.getRoute(GROUP));
    expect(shown()).toEqual([FRIENDS, INVITED]);
    await go(openJoined);
    expect(shown()).toEqual([FRIENDS, PAGE]);
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([FRIENDS]);
  });

  it('a joined one leaves neither the invite nor the list it came from', async () => {
    await open();
    await navigate(ROUTES.NOTIFICATION_CENTER);
    await navigate(ROUTES.GROUP_INVITED.getRoute(GROUP));
    expect(shown()).toEqual([HOME, modal(NOTIFICATIONS), INVITED]);
    await go(openJoined);
    expect(shown()).toEqual([HOME, PAGE]);
  });

  it('a joined one has the tabs below it after a link too', async () => {
    await open('g/abcd234567');
    await go(openJoined);
    expect(shown()).toEqual([HOME, PAGE]);
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([HOME]);
  });

  it('"Not now" on a link leads to the tabs', async () => {
    await open('g/abcd234567');
    await go(() => Navigation.goBack(ROUTES.HOME));
    expect(shown()).toEqual([HOME]);
  });

  it('a new one takes the place of the form, with the invite over it', async () => {
    await open('social');
    await navigate(ROUTES.GROUP_CREATE);
    await go(() =>
      Navigation.replaceAndOpen(
        ROUTES.GROUP.getRoute(GROUP),
        ROUTES.GROUP_INVITE.getRoute(GROUP),
      ),
    );
    expect(shown()).toEqual([
      FRIENDS,
      modal(inGroup(SCREENS.GROUP.ROOT, SCREENS.GROUP.INVITE)),
    ]);
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([FRIENDS, PAGE]);
    await go(() => Navigation.goBack());
    expect(shown()).toEqual([FRIENDS]);
  });

  it('reporting an invite returns to the one that was open', async () => {
    await open('social');
    await navigate(ROUTES.GROUP_INVITED.getRoute(GROUP));
    await navigate(ROUTES.GROUP_REPORT.getRoute(GROUP));
    expect(shown()).toEqual([
      FRIENDS,
      INVITED,
      modal(inGroup(SCREENS.GROUP.REPORT)),
    ]);
    await go(() => Navigation.dismissModal());
    expect(shown()).toEqual([FRIENDS, INVITED]);
  });

  it('leaving one closes its page as well', async () => {
    await open('social');
    await navigate(ROUTES.GROUP.getRoute(GROUP));
    await navigate(ROUTES.GROUP_SETTINGS.getRoute(GROUP));
    await go(() => Navigation.dismissModal());
    expect(shown()).toEqual([FRIENDS]);
  });

  it('a screen opened from a link goes back to the one it belongs to', async () => {
    await open(`groups/${GROUP}/edit`);
    await go(() => Navigation.goBack(ROUTES.GROUP_SETTINGS.getRoute(GROUP)));
    expect(shown()).toEqual([HOME, modal(inGroup(SCREENS.GROUP.SETTINGS))]);
  });

  it.each([
    ['a link', 'g/abcd234567', SCREENS.GROUP_JOIN],
    ['an invite', `groups/${GROUP}/invited`, SCREENS.GROUP_INVITED],
    ['a new group', 'groups/new', SCREENS.GROUP.CREATE],
    ['the settings', `groups/${GROUP}/settings`, SCREENS.GROUP.SETTINGS],
  ])(
    'a late answer to %s finds out that the user is somewhere else',
    async (_what, path, name) => {
      const live = ROUTES.DRINKING_SESSION_LIVE.getRoute(SESSION);
      await open(path);
      // Kept, as a request on its way keeps it.
      const isStillInFront = isInFront[name];
      expect(isStillInFront()).toBe(true);

      // Under the live session, and then back in front.
      await navigate(live);
      expect(isStillInFront()).toBe(false);
      await go(() => Navigation.goBack());
      expect(isStillInFront()).toBe(true);

      // Closed, on the tabs and with the live session open over them.
      await go(() => Navigation.popToTabs());
      expect(isStillInFront()).toBe(false);
      await navigate(live);
      expect(isStillInFront()).toBe(false);
    },
  );

  it('two taps open one screen', async () => {
    await open('social');
    await go(() => {
      Navigation.navigate(ROUTES.GROUP_INVITED.getRoute(GROUP));
      Navigation.navigate(ROUTES.GROUP_INVITED.getRoute(GROUP));
    });
    expect(shown()).toEqual([FRIENDS, INVITED]);
    await go(openJoined);
    await go(() => {
      Navigation.navigate(ROUTES.GROUP_MEMBERS.getRoute(GROUP));
      Navigation.navigate(ROUTES.GROUP_MEMBERS.getRoute(GROUP));
    });
    expect(shown()).toEqual([
      FRIENDS,
      modal(inGroup(SCREENS.GROUP.ROOT, SCREENS.GROUP.MEMBERS)),
    ]);
  });
});
