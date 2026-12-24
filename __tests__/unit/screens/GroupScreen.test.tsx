/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A group's page (docs/groups.md, 4.3): its parts and their order, the session
 * that's on, what its buttons do in each state, the feed under it all, and what
 * is left of it with each of the flags off. The month has its own test.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps, ComponentType, ReactNode} from 'react';
import type {GroupState} from '@hooks/useGroup';
import type {GroupFeedState} from '@hooks/useGroupFeed';
import type {GroupMonthsState} from '@hooks/useGroupMonths';
import type {GroupStartKind} from '@libs/GroupUtils';
import {getGroupPermissions} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import GroupScreen from '@screens/Groups/GroupScreen';
import {joinGroupSession, openGroupSession} from '@userActions/GroupSession';
import ROUTES from '@src/ROUTES';
import type {Group} from '@src/types/onyx';
import {
  buildGroup,
  buildGroupListItem,
  buildGroupMonths,
  buildGroupSession,
  GROUP_ID,
  KUBA,
  ME,
  TERKA,
} from '../../utils/groupFixtures';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

let mockAreGroupsEnabled = true;
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockAreSessionsEnabled = true;
let mockState: Partial<GroupState> = {};
let mockMonths: Partial<GroupMonthsState> = {};
let mockFeed: Partial<GroupFeedState> = {};
let mockKind: GroupStartKind = 'start';
let mockBlocked: Record<string, true> = {};
const mockSubmit = jest.fn(() => Promise.resolve('opened'));

const MOCKS = '../../utils/groupScreenMocks';
jest.mock('@components/Button', () => jest.requireActual<Mocks>(MOCKS).button);
jest.mock(
  '@components/Pressable',
  () => jest.requireActual<Mocks>(MOCKS).pressable,
);
jest.mock('@components/Pressable/PressableWithoutFeedback', () => ({
  __esModule: true,
  default: jest.requireActual<Mocks>(MOCKS).pressable.PressableWithFeedback,
}));
jest.mock('@components/HeaderWithBackButton', () => {
  const {View, Text} =
    jest.requireActual<
      Record<
        'View' | 'Text',
        ComponentType<{testID?: string; children: ReactNode}>
      >
    >('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      customRightButton,
    }: {
      title: string;
      customRightButton: ReactNode;
    }) => (
      <View>
        <Text testID="header-title">{title}</Text>
        {customRightButton}
      </View>
    ),
  };
});
jest.mock(
  '@components/ScreenWrapper',
  () => jest.requireActual<Mocks>(MOCKS).frame,
);
jest.mock('@components/Icon', () => jest.requireActual<Mocks>(MOCKS).nothing);
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock(
  '@components/ProfileImage',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock(
  '@components/Skeleton',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock('@components/SessionFeed/openFeedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
type CardProps = {
  item: {sessionId: string};
  onOpenMenu: (item: unknown) => void;
};
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({item, onOpenMenu}: CardProps) => (
      <Pressable
        accessibilityRole="button"
        testID={`card-${item.sessionId}`}
        onPress={() => onOpenMenu(item)}
      />
    ),
  };
});
jest.mock('@components/SessionFeed/SessionFeedMenu', () => {
  const {View} = jest.requireActual<{View: ComponentType<{testID: string}>}>(
    'react-native',
  );
  return {
    __esModule: true,
    default: ({
      isVisible,
      item,
    }: {
      isVisible: boolean;
      item: CardProps['item'];
    }) => (isVisible ? <View testID={`menu-${item.sessionId}`} /> : null),
  };
});
type ListProps = {
  data?: unknown[];
  renderItem: (info: {item: unknown}) => ReactNode;
  keyExtractor: (item: unknown) => string;
  ListHeaderComponent: ReactNode;
  ListFooterComponent: ReactNode;
  onEndReached?: () => void;
  onRefresh: () => void;
  refreshing: boolean;
};
// The list's contract without its windowing: header, rows, footer.
jest.mock('@shopify/flash-list', () => {
  const {View} = jest.requireActual<{
    View: ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    FlashList: ({
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
      ListFooterComponent,
      onEndReached,
      onRefresh,
      refreshing,
    }: ListProps) => (
      <View
        testID="group-page"
        onEndReached={onEndReached}
        onRefresh={onRefresh}
        refreshing={refreshing}>
        {ListHeaderComponent}
        {data?.map(item => (
          <View key={keyExtractor(item)}>{renderItem({item})}</View>
        ))}
        {ListFooterComponent}
      </View>
    ),
  };
});
jest.mock('@react-navigation/native', () => {
  const {useEffect} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    __esModule: true,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    useNavigation: () => ({isFocused: () => mockIsInFront}),
  };
});
jest.mock(
  '@screens/ErrorScreen/NotFoundScreen',
  () => jest.requireActual<Mocks>(MOCKS).notFound,
);
jest.mock(
  '@hooks/useLocalize',
  () => jest.requireActual<Mocks>(MOCKS).localize,
);
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSessionsEnabled,
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@hooks/useGroupMonths', () => ({
  __esModule: true,
  default: () => mockMonths,
}));
jest.mock('@hooks/useGroupFeed', () => ({
  __esModule: true,
  default: () => mockFeed,
}));
jest.mock('@hooks/useGroupSessionStart', () => ({
  __esModule: true,
  default: () => ({kind: mockKind, submit: mockSubmit}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({
    friends: {kuba: true, terka: true},
    blocked: mockBlocked,
    timezone: {selected: 'Europe/Prague'},
  }),
}));
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => ({}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  setGroupCompare: jest.fn(),
}));
jest.mock('@userActions/GroupSession', () => ({
  __esModule: true,
  joinGroupSession: jest.fn(),
  openGroupSession: jest.fn(),
  getGroupSessionErrorKind: (error: {kind: string}) => error.kind,
}));

const mockedJoin = jest.mocked(joinGroupSession);
const mockedOpen = jest.mocked(openGroupSession);
const mockedNavigate = jest.mocked(Navigation.navigate);
const refreshGroup = jest.fn(() => Promise.resolve());
const refreshMonths = jest.fn(() => Promise.resolve());
const refreshFeed = jest.fn(() => Promise.resolve());
const loadMore = jest.fn();

const SESSION = 's1';
const ITEM = {
  ownerID: KUBA,
  sessionId: 'old',
  isOwn: false,
  session: {start_time: 1},
} as unknown as GroupFeedState['items'][number];

function hold(group: Group | undefined, rest: Partial<GroupState> = {}): void {
  mockState = {
    status: 'ready',
    group,
    listItem: buildGroupListItem(),
    userID: ME,
    permissions: getGroupPermissions(group, ME),
    errorKind: undefined,
    isOffline: false,
    refresh: refreshGroup,
    ...rest,
  };
}
function holdFeed(rest: Partial<GroupFeedState> = {}): void {
  mockFeed = {
    isEnabled: true,
    items: [ITEM],
    hasMore: false,
    hasFailed: false,
    isLoadingMore: false,
    loadMore,
    refresh: refreshFeed,
    ...rest,
  };
}
const withSession = (overrides = {}) =>
  buildGroup({
    shares_month: true,
    sessions: {[SESSION]: buildGroupSession(overrides)},
  });

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupScreen>;
const open = () =>
  render(<GroupScreen route={PROPS.route} navigation={PROPS.navigation} />);
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const isDisabled = (testID: string) =>
  !!(
    screen.getByTestId(testID).props as {
      accessibilityState?: {disabled?: boolean};
    }
  ).accessibilityState?.disabled;

/** What an action asks before it goes to a session: it's answered as of now. */
function expectToKnowWhenTheUserLeft(isStillInFront: () => boolean): void {
  expect(isStillInFront()).toBe(true);
  mockIsInFront = false;
  expect(isStillInFront()).toBe(false);
}

/** The parts of the page that are there, from the top. */
function partsInOrder(): string[] {
  const PARTS = [
    'group-people',
    'group-sessions',
    'group-start-session',
    'group-invite',
    'group-month',
    'group-month-offer',
    'group-non-friends',
    'group-feed-heading',
    'card-old',
  ];
  return screen
    .getAllByTestId(/./)
    .map(node => String(node.props.testID))
    .filter(testID => PARTS.includes(testID));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockIsInFront = true;
  mockAreSessionsEnabled = true;
  mockKind = 'start';
  mockBlocked = {};
  mockMonths = {
    months: buildGroupMonths(),
    isSharing: true,
    isLoading: false,
    errorKind: undefined,
    refresh: refreshMonths,
  };
  mockedJoin.mockResolvedValue(undefined);
  mockedOpen.mockResolvedValue(undefined);
  hold(buildGroup({shares_month: true}));
  holdFeed();
});

describe("a group's page", () => {
  it('has its parts in order', () => {
    hold(withSession());
    open();
    expect(screen.getByTestId('header-title')).toHaveTextContent('Pivaři');
    expect(partsInOrder()).toEqual([
      'group-people',
      'group-sessions',
      'group-start-session',
      'group-invite',
      'group-month',
      'group-non-friends',
      'group-feed-heading',
      'card-old',
    ]);
  });

  it('leads to its people and its settings', () => {
    open();
    expect(screen.getByTestId('group-people-count')).toHaveTextContent(
      '4 people',
    );
    fireEvent.press(screen.getByTestId('group-people'));
    fireEvent.press(screen.getByTestId('group-settings'));
    expect(mockedNavigate.mock.calls).toEqual([
      [ROUTES.GROUP_MEMBERS.getRoute(GROUP_ID)],
      [ROUTES.GROUP_SETTINGS.getRoute(GROUP_ID)],
    ]);
  });

  it("says once how many people here aren't the user's friends", () => {
    open();
    fireEvent.press(screen.getByTestId('group-non-friends'));
    expect(
      screen.getByText(/You're not friends with 1 person here/),
    ).toBeTruthy();
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_MEMBERS.getRoute(GROUP_ID),
    );
  });

  it('is not there with groups off', () => {
    mockAreGroupsEnabled = false;
    open();
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(screen.queryByTestId('group-page')).toBeNull();
  });

  it('has everything but the sessions with shared sessions off', () => {
    mockAreSessionsEnabled = false;
    hold(withSession());
    open();
    expect(partsInOrder()).toEqual([
      'group-people',
      'group-invite',
      'group-month',
      'group-non-friends',
      'group-feed-heading',
      'card-old',
    ]);
  });

  it('has no feed and no heading for one with the feed off', () => {
    holdFeed({isEnabled: false, items: []});
    open();
    expect(partsInOrder()).toEqual([
      'group-people',
      'group-start-session',
      'group-invite',
      'group-month',
      'group-non-friends',
    ]);
    expect(screen.queryByTestId('group-feed-empty')).toBeNull();
  });
});

describe('a session that is on', () => {
  it('says whose it is and who is in it, and can be joined', async () => {
    hold(withSession({member_ids: [KUBA, TERKA], other_count: 1}));
    open();
    expect(
      screen.getByTestId(`group-session-host-${SESSION}`),
    ).toHaveTextContent('Hosted by Kuba');
    expect(
      screen.getByTestId(`group-session-detail-${SESSION}`),
    ).toHaveTextContent(/^since .+ · Kuba, Terka and 1 more$/);
    expect(screen.getByText('Join')).toBeTruthy();
    await press(`group-session-open-${SESSION}`);
    expect(mockedJoin).toHaveBeenCalledWith(
      GROUP_ID,
      SESSION,
      expect.any(Function),
    );
    expectToKnowWhenTheUserLeft(mockedJoin.mock.calls[0][2]);
  });

  it('is opened by somebody who is in it, also offline', async () => {
    hold(withSession({is_member: true}), {isOffline: true});
    open();
    expect(screen.getByText('Open')).toBeTruthy();
    await press(`group-session-open-${SESSION}`);
    expect(mockedOpen).toHaveBeenCalledWith(SESSION, expect.any(Function));
    expectToKnowWhenTheUserLeft(mockedOpen.mock.calls[0][1]);
    expect(mockedJoin).not.toHaveBeenCalled();
  });

  it('is the only thing to open it with: the row has just the invite then', () => {
    mockKind = 'open';
    hold(withSession({is_member: true}));
    const {unmount} = open();
    expect(partsInOrder()).toEqual(
      expect.arrayContaining(['group-sessions', 'group-invite']),
    );
    expect(screen.queryByTestId('group-start-session')).toBeNull();
    expect(screen.getAllByText('Open')).toHaveLength(1);
    unmount();

    // Their session is another one, so it can only be opened from the row.
    hold(withSession());
    open();
    expect(screen.getByTestId('group-start-session')).toBeTruthy();
  });

  it('cannot be joined offline', () => {
    hold(withSession(), {isOffline: true});
    open();
    expect(isDisabled(`group-session-open-${SESSION}`)).toBe(true);
  });

  it('says why it could not be opened, and reads the group again', async () => {
    mockedJoin.mockRejectedValueOnce({kind: 'session_not_live'});
    hold(withSession());
    const {rerender} = open();
    await press(`group-session-open-${SESSION}`);
    expect(refreshGroup).toHaveBeenCalledTimes(1);

    // The session is over, and the reason stays.
    hold(buildGroup({shares_month: true}));
    rerender(<GroupScreen route={PROPS.route} navigation={PROPS.navigation} />);
    expect(screen.queryByTestId(`group-session-${SESSION}`)).toBeNull();
    expect(screen.getByTestId('group-sessions-error')).toBeTruthy();
  });

  it('is not shown when the user has blocked its host', () => {
    mockBlocked = {[KUBA]: true};
    hold(withSession());
    open();
    expect(screen.queryByTestId('group-sessions')).toBeNull();
  });
});

describe('the buttons', () => {
  const TEXTS: Array<[GroupStartKind, string]> = [
    ['start', 'Start a session'],
    ['bring', 'Bring the crew in'],
    ['open', 'Open your session'],
  ];

  it.each(TEXTS)('say what they do: %s', async (kind, text) => {
    mockKind = kind;
    open();
    expect(screen.getByText(text)).toBeTruthy();
    await press('group-start-session');
    if (kind === 'open') {
      expect(mockSubmit).toHaveBeenCalledWith([]);
      expect(mockedNavigate).not.toHaveBeenCalled();
      return;
    }
    expect(mockSubmit).not.toHaveBeenCalled();
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_START_SESSION.getRoute(GROUP_ID),
    );
  });

  it('leave starting on without a connection, and the rest off', () => {
    hold(buildGroup(), {isOffline: true});
    const {unmount} = open();
    expect(isDisabled('group-start-session')).toBe(false);
    expect(isDisabled('group-invite')).toBe(true);
    unmount();
    mockKind = 'bring';
    open();
    expect(isDisabled('group-start-session')).toBe(true);
  });

  it('have no invite for somebody who may not', () => {
    hold(buildGroup({members_can_invite: false}));
    open();
    expect(screen.queryByTestId('group-invite')).toBeNull();
  });

  it('say so when the user is the only one here', () => {
    hold(
      buildGroup({
        members: {[ME]: {role: 'owner', joined_at: 1}},
        member_profiles: {[ME]: {display_name: 'Já'}},
      }),
    );
    mockMonths = {...mockMonths, months: undefined, isSharing: false};
    open();
    expect(screen.getByTestId('group-only-you')).toBeTruthy();
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
    expect(screen.queryByTestId('group-non-friends')).toBeNull();
  });
});

describe('the feed', () => {
  it('waits for the month above it', () => {
    mockMonths = {...mockMonths, months: undefined, isLoading: true};
    open();
    expect(screen.getByTestId('group-feed-loading')).toBeTruthy();
    expect(screen.queryByTestId('card-old')).toBeNull();
    expect(screen.getByTestId('group-page').props.onEndReached).toBeUndefined();
  });

  it('shows placeholders until the first card comes', () => {
    holdFeed({items: [], hasMore: true, isLoadingMore: true});
    open();
    expect(screen.getByTestId('group-feed-loading')).toBeTruthy();
  });

  it('says when there is nothing yet', () => {
    holdFeed({items: []});
    open();
    expect(screen.getByTestId('group-feed-empty')).toHaveTextContent(
      /^No sessions yet/,
    );
    expect(screen.queryByTestId('session-feed-end')).toBeNull();
  });

  it('can be asked for again when it did not come, but not offline', async () => {
    holdFeed({items: [], hasMore: true, hasFailed: true});
    const {unmount} = open();
    await press('group-feed-retry');
    expect(loadMore).toHaveBeenCalledTimes(1);
    unmount();
    hold(buildGroup(), {isOffline: true});
    open();
    expect(screen.getByTestId('group-feed-failed')).toBeTruthy();
    expect(screen.queryByTestId('group-feed-retry')).toBeNull();
  });

  it('says whose sessions those were at its end', () => {
    open();
    expect(screen.getByTestId('session-feed-end')).toHaveTextContent(
      /^That's every session from your friends here\./,
    );
  });

  it("opens a card's menu", async () => {
    open();
    await press('card-old');
    expect(screen.getByTestId('menu-old')).toBeTruthy();
  });

  it('is read again with everything else when the page is pulled down', async () => {
    open();
    await act(async () => {
      (screen.getByTestId('group-page').props as ListProps).onRefresh();
    });
    expect(refreshGroup).toHaveBeenCalledTimes(1);
    expect(refreshMonths).toHaveBeenCalledTimes(1);
    expect(refreshFeed).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('group-page').props.refreshing).toBe(false);
  });
});

describe('a group that is not there', () => {
  it('has its name and picture from the list while it loads', () => {
    hold(undefined, {status: 'loading'});
    open();
    expect(screen.getByTestId('header-title')).toHaveTextContent('Pivaři');
    expect(screen.getByTestId('group-people-loading')).toBeTruthy();
    expect(screen.getByTestId('group-loading')).toBeTruthy();
    expect(screen.queryByTestId('group-start-session')).toBeNull();
    expect(screen.queryByTestId('group-settings')).toBeNull();
    expect(screen.queryByTestId('group-feed-heading')).toBeNull();
  });

  it('is said to be gone, with nothing to try', () => {
    hold(undefined, {status: 'gone', listItem: undefined});
    open();
    expect(screen.getByTestId('group-gone')).toBeTruthy();
    expect(screen.queryByTestId('group-retry')).toBeNull();
    expect(screen.queryByTestId('group-start-session')).toBeNull();
  });

  it('can be read again when it did not load', async () => {
    hold(undefined, {status: 'failed', errorKind: 'unknown'});
    open();
    expect(screen.getByTestId('group-failed')).toBeTruthy();
    await press('group-retry');
    expect(refreshGroup).toHaveBeenCalledTimes(1);
  });

  it('waits for the connection offline', () => {
    hold(undefined, {status: 'failed', errorKind: 'offline', isOffline: true});
    open();
    expect(screen.getByTestId('group-failed')).toBeTruthy();
    expect(screen.queryByTestId('group-retry')).toBeNull();
  });

  it.each([
    ['a failed read', {errorKind: 'unknown'}],
    ['no connection', {errorKind: 'offline', isOffline: true}],
  ] as const)('leaves starting a session on after %s', async (_why, rest) => {
    hold(undefined, {status: 'failed', ...rest});
    const {unmount} = open();
    expect(isDisabled('group-start-session')).toBe(false);
    await press('group-start-session');
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_START_SESSION.getRoute(GROUP_ID),
    );
    unmount();

    mockAreSessionsEnabled = false;
    open();
    expect(screen.queryByTestId('group-start-session')).toBeNull();
  });
});
