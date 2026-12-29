/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session page's route with and without `ownerID` (docs/session-feed.md,
 * 3). What this pins down: every link without it is the user's own page, as
 * before; a friend's id opens the friend's read-only page, but only while the
 * feed is on; the user's own id in it is still their own page; and the own
 * page's photos open in the viewer only while the feed is on.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import type {StackScreenProps} from '@react-navigation/stack';
import useFeatureFlag from '@hooks/useFeatureFlag';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import SessionSummaryScreen from '@screens/DrinkingSession/SessionSummaryScreen';
import type CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import * as PlusActions from '@userActions/Plus';
import * as TipJarPromptActions from '@userActions/TipJarPrompt';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<Record<string, unknown>>('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));

/** How many friend's pages have been made, each one counted once. */
let mockFriendPages = 0;
jest.mock('@screens/DrinkingSession/FriendSessionSummary', () => {
  const {useState} = jest.requireActual<typeof React>('react');
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  function FriendPage({ownerID}: {ownerID: string}) {
    useState(() => {
      mockFriendPages += 1;
    });
    return <Text testID="friend-page">{ownerID}</Text>;
  }
  return {__esModule: true, default: FriendPage};
});

// The user's own page as it is today; only which page opens matters here.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol')
            ? undefined
            : () => ({}),
      },
    ),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getDerivedSwatchBorderStyle: () => ({})}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
let mockDayStartHour = 0;
jest.mock('@hooks/useOwnDayStartHour', () => ({
  __esModule: true,
  default: () => mockDayStartHour,
}));
const SOLO_SESSION = {start_time: 1, end_time: 2, type: 'live', drinks: {}};
let mockSession: Record<string, unknown>;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({s1: mockSession}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useDrinkProfile', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@libs/DrinkRanking', () => ({rankDrinkKeys: () => []}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/TipJarPrompt', () => ({armMoment: jest.fn()}));
jest.mock('@userActions/Plus', () => ({armMoment: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    navigate: jest.fn(),
    dismissModal: jest.fn(),
    popModalFlow: jest.fn(),
    getModalFlowBeneath: jest.fn(),
  },
}));

jest.mock('@components/ScreenWrapper', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({
      children,
      testID,
    }: {
      children?: React.ReactNode;
      testID?: string;
    }) => <View testID={testID}>{children}</View>,
  };
});

type HeaderProps = {onBackButtonPress: () => void};
const mockHeader = jest.fn<null, [HeaderProps]>(() => null);
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: (props: HeaderProps) => mockHeader(props),
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
type ButtonProps = {text: string; onPress: () => void};
const mockButton = jest.fn<null, [ButtonProps]>(() => null);
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: (props: ButtonProps) => mockButton(props),
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithoutFeedback: ({children}: {children?: React.ReactNode}) =>
    children ?? null,
}));
type SessionMenuProps = {onBeforeDelete: () => void};
const mockSessionMenu = jest.fn<null, [SessionMenuProps]>(() => null);
jest.mock('@components/SessionMenu', () => ({
  __esModule: true,
  default: (props: SessionMenuProps) => mockSessionMenu(props),
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
const mockMenuItem = jest.fn<null, [MenuItemProps]>(() => null);
jest.mock('@components/MenuItem', () => ({
  __esModule: true,
  default: (props: MenuItemProps) => mockMenuItem(props),
}));
jest.mock('@components/MenuItemGroup', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('@components/Section', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
const mockGallery = jest.fn<null, [SessionPhotoGalleryProps]>(() => null);
// A shared session's people; this suite is about the summary's own route.
jest.mock('@components/SharedSession/SharedSessionPeople', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="people" />};
});
jest.mock('@components/SessionPhotoGallery', () => ({
  __esModule: true,
  default: (props: SessionPhotoGalleryProps) => mockGallery(props),
}));
// The top the page has with the session replay on, and the viewer it opens a
// photo in. That page has its own suite (OwnSessionReplay.test.tsx).
jest.mock('@screens/DrinkingSession/SessionPageTop/SessionPagePhotos', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionPhotoViewer', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('expo-image', () => ({Image: () => null}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));

type MenuItemProps = {title?: string; onPress?: () => void};

type SessionPhotoGalleryProps = {viewerNumbers?: {units: number}};

type Props = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SUMMARY
>;

const mockedFlag = jest.mocked(useFeatureFlag);

/**
 * Every flag the page read before the session replay: the feed, Kiroku Plus.
 * With the replay on, the own page has another top, which has its own suite
 * (OwnSessionReplay.test.tsx). This one is about the page as it is without.
 */
const turnOnAllButReplay = () =>
  mockedFlag.mockImplementation(flag => flag !== 'SESSION_REPLAY');

function renderRoute(params: Props['route']['params']) {
  const route = {
    key: 'summary',
    name: SCREENS.DRINKING_SESSION.SUMMARY,
    params,
  } as Props['route'];
  render(
    <SessionSummaryScreen
      route={route}
      navigation={{} as Props['navigation']}
    />,
  );
}

/** The screen with one session, and a way to hand it another in place. */
function renderRouteInPlace(params: Props['route']['params']) {
  const routeOf = (next: Props['route']['params']) =>
    ({
      key: 'summary',
      name: SCREENS.DRINKING_SESSION.SUMMARY,
      params: next,
    }) as Props['route'];
  const view = render(
    <SessionSummaryScreen
      route={routeOf(params)}
      navigation={{} as Props['navigation']}
    />,
  );
  return (next: Props['route']['params']) =>
    view.rerender(
      <SessionSummaryScreen
        route={routeOf(next)}
        navigation={{} as Props['navigation']}
      />,
    );
}

beforeEach(() => {
  mockedFlag.mockReturnValue(false);
  mockFriendPages = 0;
  mockGallery.mockClear();
  mockMenuItem.mockClear();
  mockSession = SOLO_SESSION;
  mockDayStartHour = 0;
});

describe('the route', () => {
  it('keeps every older link as it was', () => {
    expect(ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1')).toBe(
      'drinking-session/s1/summary',
    );
  });

  it("names the owner of a friend's session", () => {
    expect(ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1', 'friend-1')).toBe(
      'drinking-session/s1/summary?ownerID=friend-1',
    );
  });
});

describe('when it was', () => {
  // 01:30 in the night from Friday to Saturday
  const night = {
    ...SOLO_SESSION,
    start_time: Date.parse('2026-12-26T00:30:00Z'),
    end_time: Date.parse('2026-12-26T02:00:00Z'),
    timezone: 'Europe/Prague',
  };

  it("has the weekday by the clock next to the day before, when it's on that", () => {
    mockSession = night;
    mockDayStartHour = 6;
    renderRoute({sessionId: 's1'});
    expect(screen.getByText('Dec 25, 2026 · Sat 01:30')).toBeTruthy();
    expect(screen.getByTestId('session-detail-name')).toHaveTextContent(
      'Friday night',
    );
  });

  it('has the date and the time for everybody else', () => {
    mockSession = night;
    renderRoute({sessionId: 's1'});
    expect(screen.getByText('Dec 26, 2026 · 01:30')).toBeTruthy();
  });

  it('has the date alone for one entered afterwards', () => {
    mockSession = {...night, type: 'edit'};
    mockDayStartHour = 6;
    renderRoute({sessionId: 's1'});
    expect(screen.getByText('Dec 26, 2026')).toBeTruthy();
  });
});

describe('which page opens', () => {
  it("opens the user's own page without an owner", () => {
    turnOnAllButReplay();

    renderRoute({sessionId: 's1'});

    expect(screen.getByTestId('Session Summary Screen')).toBeTruthy();
    expect(screen.queryByTestId('friend-page')).toBeNull();
  });

  it("opens a friend's page for their id while the feed is on", () => {
    turnOnAllButReplay();

    renderRoute({sessionId: 's1', ownerID: 'friend-1'});

    expect(screen.getByTestId('friend-page').props.children).toBe('friend-1');
    expect(screen.queryByTestId('Session Summary Screen')).toBeNull();
    expect(mockedFlag).toHaveBeenCalledWith(
      'SESSION_FEED' satisfies keyof typeof CONST.FEATURES,
    );
  });

  it("keeps the user's own page while the feed is off", () => {
    renderRoute({sessionId: 's1', ownerID: 'friend-1'});

    expect(screen.getByTestId('Session Summary Screen')).toBeTruthy();
    expect(screen.queryByTestId('friend-page')).toBeNull();
  });

  it("opens the user's own page for their own id", () => {
    turnOnAllButReplay();

    renderRoute({sessionId: 's1', ownerID: 'me'});

    expect(screen.getByTestId('Session Summary Screen')).toBeTruthy();
    expect(screen.queryByTestId('friend-page')).toBeNull();
  });
});

describe("a friend's page handed another session in place", () => {
  const turnOn = (...flags: Array<keyof typeof CONST.FEATURES>) =>
    mockedFlag.mockImplementation(flag => flags.includes(flag));

  it('is the same page updated while the replay is off, as it always was', () => {
    turnOn('SESSION_FEED');
    const showSession = renderRouteInPlace({
      sessionId: 's1',
      ownerID: 'friend-1',
    });

    showSession({sessionId: 's2', ownerID: 'friend-1'});
    showSession({sessionId: 's2', ownerID: 'friend-2'});

    expect(screen.getByTestId('friend-page').props.children).toBe('friend-2');
    expect(mockFriendPages).toBe(1);
  });

  it('is a new page while the replay is on, so its replay starts from nothing', () => {
    turnOn('SESSION_FEED', 'SESSION_REPLAY');
    const showSession = renderRouteInPlace({
      sessionId: 's1',
      ownerID: 'friend-1',
    });

    showSession({sessionId: 's2', ownerID: 'friend-1'});
    expect(mockFriendPages).toBe(2);

    showSession({sessionId: 's2', ownerID: 'friend-2'});
    expect(mockFriendPages).toBe(3);

    // The same session again is the same page.
    showSession({sessionId: 's2', ownerID: 'friend-2'});
    expect(mockFriendPages).toBe(3);
  });

  it('stays the page it is when the replay is turned on while it is open', () => {
    // The page has drawn its night at rest. A new page would empty it and play.
    turnOn('SESSION_FEED');
    const showSession = renderRouteInPlace({
      sessionId: 's1',
      ownerID: 'friend-1',
    });

    turnOn('SESSION_FEED', 'SESSION_REPLAY');
    showSession({sessionId: 's1', ownerID: 'friend-1'});

    expect(mockFriendPages).toBe(1);
  });

  it('stays a page for each session when the replay is turned off while it is open', () => {
    turnOn('SESSION_FEED', 'SESSION_REPLAY');
    const showSession = renderRouteInPlace({
      sessionId: 's1',
      ownerID: 'friend-1',
    });

    turnOn('SESSION_FEED');
    showSession({sessionId: 's1', ownerID: 'friend-1'});

    expect(mockFriendPages).toBe(1);
  });
});

describe('leaving the own page', () => {
  const pressArrow = () => mockHeader.mock.lastCall?.[0].onBackButtonPress();
  const pressConfirm = () => {
    const [button] = mockButton.mock.lastCall ?? [];
    expect(button?.text).toBe('common.confirm');
    button?.onPress();
  };
  const startDelete = () => mockSessionMenu.mock.lastCall?.[0].onBeforeDelete();
  const mockedBeneath = jest.mocked(Navigation.getModalFlowBeneath);

  beforeEach(() => {
    jest.mocked(Navigation.dismissModal).mockClear();
    jest.mocked(Navigation.popModalFlow).mockClear();
  });

  it.each([
    ['the header arrow', pressArrow],
    ['Confirm', pressConfirm],
  ])('goes back to the notification list by %s', (_name, press) => {
    mockedBeneath.mockReturnValue(SCREENS.RIGHT_MODAL.NOTIFICATION_CENTER);
    renderRoute({sessionId: 's1'});
    press();
    expect(Navigation.popModalFlow).toHaveBeenCalledTimes(1);
    expect(Navigation.dismissModal).not.toHaveBeenCalled();
  });

  // Home, the day overview and the live screen have nothing beneath in the
  // modal. A profile does.
  it.each([
    ['the header arrow', pressArrow, undefined],
    ['the header arrow', pressArrow, SCREENS.RIGHT_MODAL.PROFILE],
    ['Confirm', pressConfirm, undefined],
    ['Confirm', pressConfirm, SCREENS.RIGHT_MODAL.PROFILE],
  ])(
    'closes the modal by %s from anywhere else',
    (_name, press, flowBeneath) => {
      mockedBeneath.mockReturnValue(flowBeneath);
      renderRoute({sessionId: 's1'});
      press();
      expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
      expect(Navigation.popModalFlow).not.toHaveBeenCalled();
    },
  );

  it('closes the modal when the session is deleted, wherever it was opened', () => {
    mockedBeneath.mockReturnValue(SCREENS.RIGHT_MODAL.NOTIFICATION_CENTER);
    renderRoute({sessionId: 's1'});
    startDelete();
    expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
  });
});

describe('closing the own page', () => {
  const plusMoment = jest.mocked(PlusActions.armMoment);
  const tipJarMoment = jest.mocked(TipJarPromptActions.armMoment);

  beforeEach(() => {
    plusMoment.mockClear();
    tipJarMoment.mockClear();
  });

  it('is the moment for the tip jar, and for Kiroku Plus while it is on', () => {
    turnOnAllButReplay();
    renderRoute({sessionId: 's1'});
    expect(tipJarMoment).not.toHaveBeenCalled();
    expect(plusMoment).not.toHaveBeenCalled();
    screen.unmount();
    expect(tipJarMoment).toHaveBeenCalledTimes(1);
    // With the end of the session, which says whether it's too long ago.
    expect(plusMoment.mock.calls).toEqual([[SOLO_SESSION.end_time]]);
  });

  it('is nothing to Kiroku Plus while the plan is off', () => {
    renderRoute({sessionId: 's1'});
    screen.unmount();
    expect(tipJarMoment).toHaveBeenCalledTimes(1);
    expect(plusMoment).not.toHaveBeenCalled();
  });

  it('is nothing to Kiroku Plus while the session is on', () => {
    turnOnAllButReplay();
    mockSession = {...SOLO_SESSION, ongoing: true};
    renderRoute({sessionId: 's1'});
    screen.unmount();
    expect(plusMoment).not.toHaveBeenCalled();
  });

  it("isn't one on a friend's page", () => {
    turnOnAllButReplay();
    renderRoute({sessionId: 's1', ownerID: 'friend-1'});
    screen.unmount();
    expect(tipJarMoment).not.toHaveBeenCalled();
    expect(plusMoment).not.toHaveBeenCalled();
  });
});

describe("the own page's photos", () => {
  const viewerNumbers = () => mockGallery.mock.lastCall?.[0].viewerNumbers;

  it('open in the viewer, with the number on them, while the feed is on', () => {
    turnOnAllButReplay();
    renderRoute({sessionId: 's1'});
    expect(viewerNumbers()).toEqual(expect.objectContaining({units: 0}));
  });

  it('are removed on a tap as today while the feed is off', () => {
    renderRoute({sessionId: 's1'});
    expect(mockGallery).toHaveBeenCalled();
    expect(viewerNumbers()).toBeUndefined();
  });
});

describe('a session the user is no longer in', () => {
  const former = (memberStatus: string) => ({
    ...SOLO_SESSION,
    schema_version: 2,
    entries: {},
    shared: true,
    ongoing: false,
    member_status: memberStatus,
  });
  const notice = () => screen.queryByTestId('session-membership-notice');

  it.each([
    ['left', 'sharedSessionAdmin.leftAt'],
    ['removed', 'sharedSessionAdmin.removedAt'],
  ])('says that they %s it, and shows nobody else', (memberStatus, text) => {
    mockSession = former(memberStatus);
    renderRoute({sessionId: 's1'});
    expect(notice()).toHaveTextContent(text);
    expect(screen.queryByTestId('people')).toBeNull();
  });

  it('says nothing about one they are in, or a solo one', () => {
    mockSession = {...former('left'), member_status: undefined};
    renderRoute({sessionId: 's1'});
    expect(notice()).toBeNull();
    expect(screen.getByTestId('people')).toBeTruthy();
    screen.unmount();

    mockSession = SOLO_SESSION;
    renderRoute({sessionId: 's1'});
    expect(notice()).toBeNull();
  });
});
