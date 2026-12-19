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
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import SessionSummaryScreen from '@screens/DrinkingSession/SessionSummaryScreen';
import type CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));

jest.mock('@screens/DrinkingSession/FriendSessionSummary', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode; testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({ownerID}: {ownerID: string}) => (
      <Text testID="friend-page">{ownerID}</Text>
    ),
  };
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
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({
    s1: {start_time: 1, end_time: 2, type: 'live', drinks: {}},
  }),
}));
jest.mock('@hooks/useDrinkProfile', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@libs/DrinkRanking', () => ({rankDrinkKeys: () => []}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/TipJarPrompt', () => ({armMoment: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), dismissModal: jest.fn()},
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

jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithoutFeedback: ({children}: {children?: React.ReactNode}) =>
    children ?? null,
}));
jest.mock('@components/SessionMenu', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('@components/MenuItem', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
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
jest.mock('@components/SharedSession/SharedSessionPeople', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionPhotoGallery', () => ({
  __esModule: true,
  default: (props: SessionPhotoGalleryProps) => mockGallery(props),
}));
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children ?? null,
}));

type SessionPhotoGalleryProps = {viewerNumbers?: {units: number}};

type Props = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.SUMMARY
>;

const mockedFlag = jest.mocked(useFeatureFlag);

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

beforeEach(() => {
  mockedFlag.mockReturnValue(false);
  mockGallery.mockClear();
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

describe('which page opens', () => {
  it("opens the user's own page without an owner", () => {
    mockedFlag.mockReturnValue(true);

    renderRoute({sessionId: 's1'});

    expect(screen.getByTestId('Session Summary Screen')).toBeTruthy();
    expect(screen.queryByTestId('friend-page')).toBeNull();
  });

  it("opens a friend's page for their id while the feed is on", () => {
    mockedFlag.mockReturnValue(true);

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
    mockedFlag.mockReturnValue(true);

    renderRoute({sessionId: 's1', ownerID: 'me'});

    expect(screen.getByTestId('Session Summary Screen')).toBeTruthy();
    expect(screen.queryByTestId('friend-page')).toBeNull();
  });
});

describe("the own page's photos", () => {
  const viewerNumbers = () => mockGallery.mock.lastCall?.[0].viewerNumbers;

  it('open in the viewer, with the number on them, while the feed is on', () => {
    mockedFlag.mockReturnValue(true);
    renderRoute({sessionId: 's1'});
    expect(viewerNumbers()).toEqual(expect.objectContaining({units: 0}));
  });

  it('are removed on a tap as today while the feed is off', () => {
    renderRoute({sessionId: 's1'});
    expect(mockGallery).toHaveBeenCalled();
    expect(viewerNumbers()).toBeUndefined();
  });
});
