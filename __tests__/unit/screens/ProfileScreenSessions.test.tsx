/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The sessions on a profile (docs/session-feed.md, 10): the person's own, as
 * the cards of Home's feed, under their calendar. Whose profile has them and
 * when, what a card does there, where "Manage" went, and the profile as it was
 * with the feed switched off. How the list pages is `useProfileSessions.test`'s.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentType, ReactNode} from 'react';
import openFeedSession from '@components/SessionFeed/openFeedSession';
import type {ProfileSessions} from '@hooks/useProfileSessions';
import type * as Localize from '@libs/Localize';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ProfileScreen from '@screens/Profile/ProfileScreen';
import ONYXKEYS from '@src/ONYXKEYS';

const ME = 'uid-me';
const ANN = 'uid-ann';

const OWN_END = "That's every session you've logged.";
const FRIEND_END = 'No older sessions.';

type Elements = Record<
  'View' | 'Text' | 'Pressable',
  ComponentType<Record<string, unknown>>
>;

let mockOnyx: Record<string, unknown> = {};
let mockIsFeedOn = true;
let mockIsTransitionDone = true;
let mockPreferences: Record<string, unknown> | undefined = {};
let mockFriendSessions: Record<string, unknown> | undefined = {};
let mockSessions: ProfileSessions;
const mockLoadMore = jest.fn();
const mockUseProfileSessions = jest.fn<
  ProfileSessions,
  [string, boolean, boolean]
>(() => mockSessions);

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'uid-me'}};
  return {useFirebase: () => ({auth})};
});
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/App', () => ({clearLastViewedCalendarDate: jest.fn()}));
jest.mock('@userActions/Profile', () => ({openFriendList: jest.fn()}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag === 'SESSION_FEED' && mockIsFeedOn,
}));
jest.mock('@hooks/useProfileSessions', () => ({
  __esModule: true,
  default: (userID: string, isOwn: boolean, isEnabled: boolean) =>
    mockUseProfileSessions(userID, isOwn, isEnabled),
}));
jest.mock('@hooks/useNow', () => ({__esModule: true, default: () => 0}));
jest.mock('@hooks/useFriendProfile', () => ({
  __esModule: true,
  default: (userID: string) => ({
    userData: (mockOnyx.userDataList as Record<string, unknown> | undefined)?.[
      userID
    ],
    isLoading: false,
  }),
}));
jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: () => ({
    preferences: mockPreferences,
    isLoading: false,
    readStatus: 'answered',
    retry: jest.fn(),
  }),
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: () => ({
    data: mockFriendSessions,
    isLoading: false,
    isFetchingOlderMonths: false,
    readStatus: 'answered',
    retry: jest.fn(),
  }),
}));
jest.mock('@hooks/useUserMonthlyStats', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useReadyAfterScreenTransition', () => ({
  __esModule: true,
  default: () => ({
    isReady: mockIsTransitionDone,
    onEntryTransitionEnd: jest.fn(),
  }),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<typeof Localize>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (...phrase: [never, never]) => translate('en', ...phrase),
    }),
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({heading: '#000000'}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getIconFillColor: () => '#000000'}),
}));

jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: ReactNode}) => children,
}));
jest.mock('@components/ScrollView', () => {
  const {View} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({children}: {children: ReactNode}) => (
      <View testID="profile-scroll">{children}</View>
    ),
  };
});
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: ({customRightButton}: {customRightButton?: ReactNode}) =>
    customRightButton ?? null,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    PressableWithoutFeedback: ({
      testID,
      accessibilityLabel,
      onPress,
    }: {
      testID?: string;
      accessibilityLabel?: string;
      onPress?: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        onPress={onPress}
      />
    ),
  };
});
jest.mock('@components/Social/ProfileOverview', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Items/MonthlyOverviewCard', () => ({
  __esModule: true,
  default: () => null,
  MonthlyOverviewCardSkeleton: () => null,
}));
jest.mock('@components/SessionsCalendar', () => {
  const {View} = jest.requireActual<Elements>('react-native');
  return {__esModule: true, default: () => <View testID="calendar" />};
});
jest.mock(
  '@components/SessionsCalendar/SessionsCalendarCompactSkeleton',
  () => ({__esModule: true, default: () => null}),
);
jest.mock('@components/ManageFriendPopover', () => {
  const {View} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({isVisible}: {isVisible: boolean}) =>
      isVisible ? <View testID="manage-menu" /> : null,
  };
});
jest.mock('@components/Social/FriendPrivacyStatus', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/FriendRequestAnswer', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/AddFriendButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({children}: {children?: ReactNode}) => <Text>{children}</Text>,
  };
});
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress}: {text?: string; onPress?: () => void}) => (
      <Text onPress={onPress}>{text}</Text>
    ),
  };
});

jest.mock('@components/SessionFeed/openFeedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
type CardProps = {
  item: SessionFeedItem;
  profile?: {display_name?: string};
  onOpen: (item: SessionFeedItem) => void;
  onOpenMenu: (item: SessionFeedItem) => void;
};
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {Pressable, Text} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({item, profile, onOpen, onOpenMenu}: CardProps) => (
      <>
        <Pressable
          accessibilityRole="button"
          testID={`card-${item.sessionId}`}
          onPress={() => onOpen(item)}>
          <Text>{profile?.display_name}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID={`dots-${item.sessionId}`}
          onPress={() => onOpenMenu(item)}
        />
      </>
    ),
  };
});
type MenuProps = {
  isVisible: boolean;
  isOnProfile?: boolean;
  item: CardProps['item'];
};
jest.mock('@components/SessionFeed/SessionFeedMenu', () => {
  const {View} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({isVisible, isOnProfile, item}: MenuProps) =>
      isVisible ? (
        <View
          testID={`menu-${item.sessionId}`}
          accessibilityHint={isOnProfile ? 'on a profile' : 'elsewhere'}
        />
      ) : null,
  };
});
type FooterProps = {hasMore: boolean; isLoadingMore: boolean; endText: string};
jest.mock('@components/SessionFeed/SessionFeedFooter', () => {
  const {Text} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    default: ({hasMore, isLoadingMore, endText}: FooterProps) => (
      <Text testID="footer">
        {isLoadingMore ? 'loading' : ''}
        {hasMore ? '' : endText}
      </Text>
    ),
  };
});
type ListProps = {
  data?: SessionFeedItem[];
  renderItem: (info: {item: SessionFeedItem}) => ReactNode;
  keyExtractor: (item: SessionFeedItem) => string;
  ListHeaderComponent: ReactNode;
  ListFooterComponent: ReactNode;
  onEndReached?: () => void;
};
// The list's contract without its windowing: header, rows, footer.
jest.mock('@shopify/flash-list', () => {
  const {View} = jest.requireActual<Elements>('react-native');
  return {
    __esModule: true,
    FlashList: ({
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
      ListFooterComponent,
      onEndReached,
    }: ListProps) => (
      <View testID="profile-sessions" onEndReached={onEndReached}>
        {ListHeaderComponent}
        {data?.map(item => (
          <View key={keyExtractor(item)}>{renderItem({item})}</View>
        ))}
        {ListFooterComponent}
      </View>
    ),
  };
});

function makeItem(ownerID: string, sessionId: string): SessionFeedItem {
  return {
    ownerID,
    sessionId,
    isOwn: ownerID === ME,
    session: {start_time: 1},
  };
}

function setSessions(sessions: Partial<ProfileSessions>): void {
  mockSessions = {
    items: [],
    hasMore: false,
    isLoadingMore: false,
    loadMore: mockLoadMore,
    ...sessions,
  };
}

function profileOf(userID: string) {
  const props = {route: {params: {userID}}} as unknown as React.ComponentProps<
    typeof ProfileScreen
  >;
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <ProfileScreen {...props} />;
}

const cards = () =>
  screen.queryAllByTestId(/^card-/).map(card => card.props.testID as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockIsFeedOn = true;
  mockIsTransitionDone = true;
  mockPreferences = {};
  mockFriendSessions = {};
  mockOnyx = {
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {profile: {display_name: 'Me'}, friends: {[ANN]: true}},
      [ANN]: {profile: {display_name: 'Ann'}, friends: {[ME]: true}},
    },
  };
  setSessions({items: [makeItem(ANN, 'recent'), makeItem(ANN, 'old')]});
});

describe('the sessions on a profile', () => {
  it("shows a friend's sessions as cards under their calendar", () => {
    render(profileOf(ANN));

    expect(mockUseProfileSessions).toHaveBeenLastCalledWith(ANN, false, true);
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(cards()).toEqual(['card-recent', 'card-old']);
    expect(screen.getAllByText('Ann')).toHaveLength(2);
    expect(screen.getByTestId('profile-sessions-gap')).toBeTruthy();
    expect(screen.getByTestId('footer').props.children).toContain(FRIEND_END);
  });

  it('shows your own on your profile', () => {
    setSessions({items: [makeItem(ME, 'mine')]});
    render(profileOf(ME));

    expect(mockUseProfileSessions).toHaveBeenLastCalledWith(ME, true, true);
    expect(cards()).toEqual(['card-mine']);
    expect(screen.getByText('Me')).toBeTruthy();
    expect(screen.getByTestId('footer').props.children).toContain(OWN_END);
  });

  it("doesn't say it's the end while older ones may come", () => {
    setSessions({items: [makeItem(ANN, 'recent')], hasMore: true});
    render(profileOf(ANN));

    expect(screen.getByTestId('footer').props.children).not.toContain(
      FRIEND_END,
    );
  });

  it('asks for older ones at the end of the list', () => {
    render(profileOf(ANN));

    fireEvent(screen.getByTestId('profile-sessions'), 'endReached');
    expect(mockLoadMore).toHaveBeenCalledTimes(1);
  });

  it('opens a session from its card', () => {
    render(profileOf(ANN));

    fireEvent.press(screen.getByTestId('card-old'));
    expect(openFeedSession).toHaveBeenCalledWith(makeItem(ANN, 'old'));
  });

  it('opens the menu of a card as one on a profile', () => {
    render(profileOf(ANN));
    expect(screen.queryByTestId('menu-recent')).toBeNull();

    fireEvent.press(screen.getByTestId('dots-recent'));
    expect(screen.getByTestId('menu-recent').props.accessibilityHint).toBe(
      'on a profile',
    );
  });

  it('has nothing under the calendar of somebody without sessions', () => {
    setSessions({items: []});
    render(profileOf(ANN));

    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(cards()).toEqual([]);
    expect(screen.queryByTestId('profile-sessions-gap')).toBeNull();
    expect(screen.queryByTestId('footer')).toBeNull();
  });

  // Her newest sessions are private, and the older ones are on their way.
  it('says so while it looks for sessions it has none of yet', () => {
    setSessions({items: [], isLoadingMore: true});
    render(profileOf(ANN));

    expect(cards()).toEqual([]);
    expect(screen.queryByTestId('profile-sessions-gap')).toBeNull();
    expect(screen.getByTestId('footer').props.children).toContain('loading');
  });

  it('waits for the screen to slide in, as the calendar does', () => {
    mockIsTransitionDone = false;
    render(profileOf(ANN));

    expect(mockUseProfileSessions).toHaveBeenLastCalledWith(ANN, false, false);
    expect(cards()).toEqual([]);
    expect(screen.queryByTestId('footer')).toBeNull();
  });

  it('shows none on a private profile', () => {
    mockPreferences = undefined;
    render(profileOf(ANN));

    expect(screen.getByText('Private profile')).toBeTruthy();
    expect(mockUseProfileSessions).toHaveBeenLastCalledWith(ANN, false, false);
    expect(cards()).toEqual([]);
  });

  // A refused read takes her sessions off the device. Whatever the list still
  // holds for a moment goes with the calendar.
  it('shows none once her sessions are kept back', () => {
    mockFriendSessions = undefined;
    render(profileOf(ANN));

    expect(screen.queryByTestId('calendar')).toBeNull();
    expect(mockUseProfileSessions).toHaveBeenLastCalledWith(ANN, false, false);
    expect(cards()).toEqual([]);
  });
});

describe('"Manage" on a profile', () => {
  it("is in the header of somebody else's profile, above the list", () => {
    render(profileOf(ANN));
    expect(screen.queryByText('Manage')).toBeNull();
    expect(screen.queryByTestId('manage-menu')).toBeNull();

    fireEvent.press(screen.getByLabelText('Manage'));
    expect(screen.getByTestId('manage-menu')).toBeTruthy();
  });

  it("isn't on your own profile", () => {
    render(profileOf(ME));
    expect(screen.queryByTestId('profile-manage')).toBeNull();
  });
});

describe('a profile with the feed switched off', () => {
  beforeEach(() => {
    mockIsFeedOn = false;
  });

  it('is as it was: no cards, and "Manage" at its end', () => {
    render(profileOf(ANN));

    expect(screen.getByTestId('profile-scroll')).toBeTruthy();
    expect(screen.getByTestId('calendar')).toBeTruthy();
    expect(screen.queryByTestId('profile-sessions')).toBeNull();
    expect(mockUseProfileSessions).not.toHaveBeenCalled();
    expect(cards()).toEqual([]);
    expect(screen.queryByTestId('profile-manage')).toBeNull();

    fireEvent.press(screen.getByText('Manage'));
    expect(screen.getByTestId('manage-menu')).toBeTruthy();
  });
});
