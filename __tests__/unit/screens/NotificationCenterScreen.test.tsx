/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * The list behind the bell, on real Onyx, with the API and the hooks that need
 * a device or a signed-in user stubbed.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import {AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import Onyx from 'react-native-onyx';
import WaitingNotificationRow from '@components/NotificationCenter/WaitingNotificationRow';
import * as API from '@libs/API';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import Navigation from '@libs/Navigation/Navigation';
import NotificationCenterScreen from '@screens/NotificationCenterScreen';
import * as Friends from '@userActions/Friends';
import {respondToGroupInvite} from '@userActions/GroupMembership';
import {fetchUserProfiles} from '@userActions/Profile';
import declineSessionInvite from '@userActions/SessionInvite';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  GroupList,
  NotificationRecord,
  NotificationsData,
} from '@src/types/onyx';
import {buildGroupListItem, GROUP_ID} from '../../utils/groupFixtures';
import settleTurns from '../../utils/settleTurns';

const ME = 'me';
const {TYPE} = CONST.NOTIFICATIONS;
const MINUTE = 60 * 1000;
const NOW = Date.now();

let mockIsOffline = false;
let mockIsFocused = true;

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => mockIsFocused,
  useFocusEffect: () => undefined,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  __esModule: true,
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () =>
    jest
      .requireActual<{
        useOnyx: (key: string) => [unknown];
      }>('react-native-onyx')
      .useOnyx('userDataList')[0],
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@libs/Network/NetworkStore', () => ({
  __esModule: true,
  isOffline: () => mockIsOffline,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    preferredLocale: 'en',
    translate: (...args: unknown[]) =>
      jest
        .requireActual<{
          translate: (...all: unknown[]) => string;
        }>('@libs/Localize')
        .translate('en', ...args),
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUserProfiles: jest.fn(),
}));
jest.mock('@userActions/Friends', () => ({
  __esModule: true,
  acceptFriendRequest: jest.fn(),
  deleteFriendRequest: jest.fn(),
  clearFriendActionError: jest.fn(),
}));
jest.mock('@userActions/Nearby', () => ({
  __esModule: true,
  dismissNearbyMatch: jest.fn(),
}));
jest.mock('@userActions/GroupMembership', () => ({
  __esModule: true,
  respondToGroupInvite: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/SessionInvite', () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve()),
}));
// The real ones animate on the native side, which isn't here. These keep what
// the test looks at: the label, the role, and that a disabled one does nothing.
type MockPressableProps = {
  children?: ReactNode;
  text?: string;
  isLoading?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  isDisabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
};
function mockPressable({
  children,
  text,
  isLoading,
  onPress,
  disabled,
  isDisabled,
  accessibilityLabel,
  testID,
}: MockPressableProps) {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ElementType;
    Text: React.ElementType;
  }>('react-native');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{busy: !!isLoading}}
      disabled={!!disabled || !!isDisabled || !!isLoading}
      onPress={onPress}
      testID={testID}>
      {text ? <Text>{text}</Text> : children}
    </Pressable>
  );
}
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: (props: MockPressableProps) => mockPressable(props),
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: (props: MockPressableProps) => mockPressable(props),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/MessagesRow', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({messages}: {messages: Record<string, string>}) => (
      <Text>{Object.values(messages).join()}</Text>
    ),
  };
});
jest.mock('@components/Skeleton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {__esModule: true, default: () => <Text>Not found</Text>};
});

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedNavigate = jest.mocked(Navigation.navigate);
const mockedFetchProfiles = jest.mocked(fetchUserProfiles);

let nextId = 0;
function record(
  type: string,
  minutesAgo: number,
  rest: Partial<NotificationRecord> = {},
): NotificationRecord {
  nextId += 1;
  return {
    id: `n${nextId}`,
    type,
    created_at: NOW - minutesAgo * MINUTE,
    ...rest,
  };
}
const accepted = (minutesAgo: number, actorID: string) =>
  record(TYPE.FRIEND_REQUEST_ACCEPTED, minutesAgo, {actor_id: actorID});

const list = (
  records: NotificationRecord[],
  rest: Partial<NotificationsData> = {},
): NotificationsData => ({
  items: Object.fromEntries(records.map(item => [item.id, item])),
  seen_at: 0,
  ...rest,
});

const profile = (name: string) => ({
  profile: {display_name: name, photo_url: ''},
});

async function open({
  data,
  users = {},
  me = {},
  groups,
  isEnabled = true,
}: {
  data?: NotificationsData;
  users?: Record<string, unknown>;
  me?: Record<string, unknown>;
  /** The user's groups. Leaving them out leaves the feature off. */
  groups?: GroupList;
  isEnabled?: boolean;
}) {
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {
      feature_flags: {
        NOTIFICATION_BELL: isEnabled,
        SHARED_SESSIONS: true,
        SESSION_OPS: true,
        SESSIONS_V2_SCHEMA: true,
        GROUPS: !!groups,
      },
    },
    ...(groups && {[ONYXKEYS.GROUP_LIST]: groups}),
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: {...profile('Me'), ...me}, ...users},
    ...(data && {[ONYXKEYS.NOTIFICATIONS]: data}),
  });
  const view = render(<NotificationCenterScreen />);
  await settleTurns();
  return {
    rerender: async () => {
      view.rerender(<NotificationCenterScreen />);
      await settleTurns();
    },
  };
}

/** Everything in the list that is text, top to bottom. */
const texts = () =>
  screen
    .getAllByText(/./)
    .map(node => String(node.props.children))
    .filter(text => !/^\d+ (min|h)$/.test(text));

const NEWEST = 'the newest';

/** The rows in the list, drawn or not. A test has no window to draw them in. */
const listItems = () =>
  screen.getByTestId('notifications-list').props.data as Array<{type: string}>;

/** The times the screen has reported as seen. */
const seenCalls = () =>
  mockedRequest.mock.calls
    .filter(
      ([command]) =>
        command === SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN,
    )
    .map(([, parameters]) => (parameters as {seenAt: number}).seenAt);

/**
 * The pages the screen has asked for, by their cursor. The newest one has none,
 * and gets a name: `toEqual` takes a missing `undefined` for a match.
 */
const pages = () =>
  mockedRequest.mock.calls
    .filter(([command]) => command === READ_COMMANDS.OPEN_NOTIFICATIONS)
    .map(
      ([, parameters]) => (parameters as {before?: string}).before ?? NEWEST,
    );

/** Whether the Refresh button shows that it's at work. */
const isBusy = () => {
  const {accessibilityState} = screen.getByRole('button', {name: 'Refresh'})
    .props as {accessibilityState: {busy: boolean}};
  return accessibilityState.busy;
};

type Answer = () => Promise<unknown>;
const refuse = (status: string) => () =>
  Promise.reject(new HttpsError({message: 'No', status}));
const never: Answer = () => new Promise(() => {});

/** What the server says. It takes "seen", and has nothing new, unless told. */
function serve({
  newest = () => Promise.resolve({jsonCode: 200}),
  older = () => Promise.resolve({jsonCode: 200}),
  seen = () => Promise.resolve({jsonCode: 200}),
}: {newest?: Answer; older?: Answer; seen?: Answer} = {}) {
  mockedRequest.mockImplementation(((command: string, parameters: unknown) => {
    if (command === SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN) {
      return seen();
    }
    return (parameters as {before?: string}).before ? older() : newest();
  }) as typeof API.makeRequestWithSideEffects);
}

/** An answer that comes when the test says so. */
function hold(answer: Answer): {answer: Answer; release: () => Promise<void>} {
  let resolve: (value: Promise<unknown>) => void = () => {};
  return {
    answer: () =>
      new Promise(res => {
        resolve = res;
      }),
    release: async () => {
      resolve(answer());
      await settleTurns();
    },
  };
}
const answerList = (data: NotificationsData) => async () => {
  await Onyx.set(ONYXKEYS.NOTIFICATIONS, data);
  return {jsonCode: 200};
};
/** An older page. The last one, unless it has a cursor: `null` takes it away. */
const answerMerge = (data: NotificationsData) => async () => {
  await Onyx.merge(ONYXKEYS.NOTIFICATIONS, {
    ...data,
    next_cursor: data.next_cursor ?? null,
  });
  return {jsonCode: 200};
};

let appState: AppStateStatus = 'active';
let appStateListeners: Array<(state: AppStateStatus) => void> = [];

/** The app goes to the back or comes to the front, as the device reports it. */
async function changeAppState(state: AppStateStatus) {
  appState = state;
  act(() => appStateListeners.forEach(listener => listener(state)));
  await settleTurns();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  Object.defineProperty(AppState, 'currentState', {get: () => appState});
});

beforeEach(async () => {
  nextId = 0;
  mockIsOffline = false;
  mockIsFocused = true;
  jest.clearAllMocks();
  appStateListeners = [];
  appState = 'active';
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event, listener) => {
      appStateListeners.push(listener);
      return {
        remove: () => {
          appStateListeners = appStateListeners.filter(
            other => other !== listener,
          );
        },
      };
    });
  mockedFetchProfiles.mockReset();
  mockedFetchProfiles.mockResolvedValue({});
  mockedRequest.mockReset();
  serve();
  await Onyx.clear();
});

describe('the sections', () => {
  const users = {
    kuba: profile('Kuba'),
    lucie: profile('Lucie'),
    terka: profile('Terka'),
    ben: profile('Ben'),
  };
  const me = {
    friend_requests: {lucie: 'received', somebody: 'sent'},
    session_invites: {
      s1: {
        session_id: 's1',
        invited_by: 'kuba',
        invited_at: NOW - 5 * MINUTE,
        name: 'Quiz',
      },
    },
  };

  it('are what waits, what is new and the rest, in that order', async () => {
    await open({
      users,
      me,
      data: list(
        [
          accepted(300, 'ben'),
          accepted(35, 'terka'),
          record(TYPE.SESSION_INVITE, 5, {
            actor_id: 'kuba',
            key: 'session_invite:s1',
          }),
          record(TYPE.FRIEND_REQUEST_RECEIVED, 10, {
            actor_id: 'lucie',
            key: 'friend_request_received:lucie',
          }),
          // Answered long ago.
          record(TYPE.FRIEND_REQUEST_RECEIVED, 20, {
            actor_id: 'ben',
            key: 'friend_request_received:ben',
          }),
        ],
        {seen_at: NOW - 60 * MINUTE},
      ),
    });

    expect(texts()).toEqual([
      'Waiting for you · 2',
      'Kuba',
      'Invited you to Quiz',
      'Join',
      'Lucie',
      'Wants to be friends',
      'Accept',
      'New · 1',
      'Terka',
      'Accepted your friend request',
      'Earlier',
      'Ben',
      'Accepted your friend request',
    ]);
    // The headings are headings.
    expect(screen.getAllByRole('header')).toHaveLength(3);
  });

  it('have no name when there is only the past', async () => {
    await open({
      users,
      data: list([accepted(90, 'terka')], {seen_at: NOW}),
    });
    expect(texts()).toEqual(['Terka', 'Accepted your friend request']);
  });

  it('stay as they are after the opening, also with what comes later', async () => {
    const first = accepted(35, 'terka');
    await open({
      users,
      data: list([first, accepted(300, 'ben')], {seen_at: NOW - 60 * MINUTE}),
    });
    // Seen already, and still under "New".
    expect(seenCalls()).toEqual([first.created_at]);
    expect(texts()).toContain('New · 1');

    const second = accepted(1, 'lucie');
    await act(() =>
      Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items: {[second.id]: second}}),
    );
    await settleTurns();
    expect(texts()).toEqual([
      'New · 2',
      'Lucie',
      'Accepted your friend request',
      'Terka',
      'Accepted your friend request',
      'Earlier',
      'Ben',
      'Accepted your friend request',
    ]);
    expect(seenCalls()).toEqual([first.created_at, second.created_at]);
  });
});

describe('what counts as seen', () => {
  const users = {terka: profile('Terka')};

  it('is not sent when it is known already', async () => {
    const item = accepted(35, 'terka');
    await open({users, data: list([item], {seen_at: item.created_at})});
    expect(seenCalls()).toEqual([]);
  });

  it('waits until somebody is looking', async () => {
    appState = 'background';
    const item = accepted(35, 'terka');
    await open({users, data: list([item])});
    expect(seenCalls()).toEqual([]);
    await changeAppState('active');
    expect(seenCalls()).toEqual([item.created_at]);
  });

  it('leaves out what comes while the app is in the back', async () => {
    const first = accepted(35, 'terka');
    await open({users, data: list([first])});
    await changeAppState('background');
    const second = accepted(1, 'terka');
    await act(() =>
      Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items: {[second.id]: second}}),
    );
    await settleTurns();
    expect(seenCalls()).toEqual([first.created_at]);
    await changeAppState('active');
    expect(seenCalls()).toEqual([first.created_at, second.created_at]);
  });

  it('is sent once more on the next visit after a failure, and not before', async () => {
    serve({seen: refuse('500')});
    const item = accepted(35, 'terka');
    const {rerender} = await open({users, data: list([item])});
    await rerender();
    await changeAppState('background');
    await changeAppState('active');
    expect(seenCalls()).toEqual([item.created_at]);

    screen.unmount();
    render(<NotificationCenterScreen />);
    await settleTurns();
    expect(seenCalls()).toEqual([item.created_at, item.created_at]);
    // It's not new again for that.
    expect(texts()).toEqual(['Terka', 'Accepted your friend request']);
  });

  it('is sent when the connection comes back', async () => {
    mockIsOffline = true;
    const item = accepted(35, 'terka');
    const {rerender} = await open({users, data: list([item])});
    expect(seenCalls()).toEqual([]);
    mockIsOffline = false;
    await rerender();
    expect(seenCalls()).toEqual([item.created_at]);
  });

  it('stays seen when the server brings an older time', async () => {
    const item = accepted(35, 'terka');
    const older = {seen_at: NOW - 60 * MINUTE};
    // The page was put together before the server heard.
    const page = hold(answerList(list([item], older)));
    serve({newest: page.answer});
    await open({users, data: list([item], older)});
    expect(seenCalls()).toEqual([item.created_at]);
    await page.release();
    // App open can do the same, at any time.
    await act(() => Onyx.set(ONYXKEYS.NOTIFICATIONS, list([item], older)));
    await settleTurns();
    expect(seenCalls()).toEqual([item.created_at]);
    expect(texts()).toContain('New · 1');

    screen.unmount();
    render(<NotificationCenterScreen />);
    await settleTurns();
    expect(texts()).toEqual(['Terka', 'Accepted your friend request']);
  });
});

describe('the rows', () => {
  const NEWS = 'Accepted your friend request';

  it('wait for their person, and show without one who has no profile', async () => {
    const fetched = hold(async () => {
      await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {bob: profile('Bob')});
      return {};
    });
    mockedFetchProfiles.mockImplementation(fetched.answer as never);
    await open({
      data: list([accepted(1, 'ann'), accepted(2, 'bob')], {seen_at: NOW}),
    });
    expect(mockedFetchProfiles.mock.calls).toEqual([[['ann', 'bob']]]);
    // Still what it looks like while it loads.
    expect(screen.queryByText(/./)).toBeNull();
    expect(listItems()).toHaveLength(8);

    await fetched.release();
    expect(texts()).toEqual(['Someone', NEWS, 'Bob', NEWS]);
    expect(mockedFetchProfiles).toHaveBeenCalledTimes(1);

    // The name is there as soon as the profile is.
    await act(() =>
      Onyx.merge(ONYXKEYS.USER_DATA_LIST, {ann: profile('Ann')} as never),
    );
    await settleTurns();
    expect(texts()).toEqual(['Ann', NEWS, 'Bob', NEWS]);
  });

  it('keep the place of somebody who is still being fetched', async () => {
    mockedFetchProfiles.mockImplementation(never as never);
    await open({
      users: {bob: profile('Bob')},
      me: {friend_requests: {cat: 'received'}},
      data: list([accepted(1, 'ann'), accepted(2, 'bob')], {seen_at: 1}),
    });
    expect(texts()).toEqual(['Waiting for you · 1', 'New · 2', 'Bob', NEWS]);
    expect(listItems().map(({type}) => type)).toEqual([
      'header',
      'skeleton',
      'header',
      'skeleton',
      'told',
    ]);
  });

  it.each([
    ['the profiles cannot be fetched', false],
    ['offline', true],
  ])(
    'show without a name when %s, and ask again on the next visit',
    async (_name, isOffline) => {
      mockIsOffline = isOffline;
      mockedFetchProfiles.mockRejectedValue(new Error('No'));
      await open({data: list([accepted(1, 'ann')], {seen_at: NOW})});
      expect(texts()).toEqual(['Someone', NEWS]);

      screen.unmount();
      mockIsOffline = false;
      mockedFetchProfiles.mockImplementation(async () => {
        await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
          ann: profile('Ann'),
        });
        return {};
      });
      render(<NotificationCenterScreen />);
      await settleTurns();
      expect(texts()).toEqual(['Ann', NEWS]);
    },
  );

  it('open what they are about, and read as one', async () => {
    const item = accepted(35, 'terka');
    await open({
      users: {terka: profile('Terka')},
      data: list([item], {seen_at: NOW}),
    });
    const row = screen.getByLabelText(
      /^Terka, Accepted your friend request, \d+ min$/,
    );
    fireEvent.press(row);
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.PROFILE.getRoute('terka'),
    );
  });

  it('do not open the profile of somebody without one', async () => {
    const item = accepted(35, 'terka');
    await open({data: list([item], {seen_at: NOW})});
    const row = screen.getByTestId(`notification-${item.id}`);
    expect(row.props.accessibilityLabel).toMatch(/^Someone, Accepted/);
    expect(row.props.accessibilityRole).toBeUndefined();
    fireEvent.press(row);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('open nothing for a path that is not one of ours', async () => {
    const item = record(TYPE.ANNOUNCEMENT, 5, {
      text: {en: 'News'},
      path: 'https://example.com',
    });
    await open({data: list([item], {seen_at: NOW})});
    const row = screen.getByTestId(`notification-${item.id}`);
    expect(row.props.accessibilityLabel).toMatch(/^Kiroku, News, /);
    fireEvent.press(row);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });
});

describe('a row about a session of theirs', () => {
  const closed = record(TYPE.SESSION_AUTO_CLOSED, 5, {
    params: {sessionId: 's1', sessionName: 'Quiz'},
  });
  const session = {start_time: NOW - 300 * MINUTE, type: 'live'};
  const holdSessions = async (sessions: Record<string, unknown>) => {
    await act(() =>
      Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: sessions} as never),
    );
    await settleTurns();
  };
  const row = () => screen.getByTestId(`notification-${closed.id}`);
  const isPressable = () => row().props.accessibilityRole === 'button';

  it('opens it while the app holds it', async () => {
    await holdSessions({s1: session});
    await open({data: list([closed], {seen_at: NOW})});
    fireEvent.press(row());
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
    );
  });

  it('opens nothing without it, until it comes', async () => {
    await holdSessions({s2: session});
    await open({data: list([closed], {seen_at: NOW})});
    expect(texts()).toContain('Kiroku');
    expect(isPressable()).toBe(false);
    fireEvent.press(row());
    expect(mockedNavigate).not.toHaveBeenCalled();

    await holdSessions({s1: session});
    expect(isPressable()).toBe(true);
    fireEvent.press(row());
    expect(mockedNavigate).toHaveBeenCalledTimes(1);
  });

  it('opens nothing once it is deleted, unless that is undone', async () => {
    await holdSessions({s1: session});
    await open({data: list([closed], {seen_at: NOW})});
    await act(() =>
      Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, {
        userID: ME,
        sessionId: 's1',
        sessionName: 'Quiz',
        runID: 'run',
      }),
    );
    await settleTurns();
    expect(isPressable()).toBe(false);
    await act(() => Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, null));
    await settleTurns();
    expect(isPressable()).toBe(true);
  });
});

describe('the buttons', () => {
  it('answer a request, and say whose', async () => {
    await open({
      users: {lucie: profile('Lucie')},
      me: {friend_requests: {ann: 'received', lucie: 'received'}},
      data: list([]),
    });
    fireEvent.press(screen.getByLabelText('Accept the friend request, Lucie'));
    expect(Friends.acceptFriendRequest).toHaveBeenCalledWith('lucie');
    // Also from somebody without a profile.
    fireEvent.press(
      screen.getByLabelText('Decline the friend request, Someone'),
    );
    expect(Friends.deleteFriendRequest).toHaveBeenCalledWith('ann');
    // The buttons aren't the row.
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('cannot be pressed twice, and say when an answer failed', async () => {
    const label = 'Accept the friend request, Someone';
    await open({me: {friend_requests: {ann: 'received'}}, data: list([])});
    await act(() =>
      Onyx.merge(ONYXKEYS.FRIENDS_METADATA, {ann: {pendingAction: 'update'}}),
    );
    await settleTurns();
    fireEvent.press(screen.getByLabelText(label));
    expect(Friends.acceptFriendRequest).not.toHaveBeenCalled();

    await act(() =>
      Onyx.merge(ONYXKEYS.FRIENDS_METADATA, {ann: {errors: {'1': 'Failed'}}}),
    );
    await settleTurns();
    expect(screen.getByText('Failed')).toBeTruthy();
    // The error line has only just come, so the rows have moved.
    const afterThePause = performance.now() + 400;
    const clockSpy = jest
      .spyOn(performance, 'now')
      .mockReturnValue(afterThePause);
    fireEvent.press(screen.getByLabelText(label));
    clockSpy.mockRestore();
    expect(Friends.acceptFriendRequest).toHaveBeenCalledTimes(1);
  });

  it('open an invite offline, and do not decline it', async () => {
    mockIsOffline = true;
    await open({
      users: {kuba: profile('Kuba')},
      me: {
        session_invites: {
          s1: {
            session_id: 's1',
            invited_by: 'kuba',
            invited_at: NOW,
            name: 'Quiz',
          },
        },
      },
      data: list([]),
    });
    fireEvent.press(
      screen.getByTestId('notification-decline-session_invite:s1'),
    );
    expect(declineSessionInvite).not.toHaveBeenCalled();
    fireEvent.press(
      screen.getByTestId('notification-accept-session_invite:s1'),
    );
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute('s1'),
    );
  });
});

describe('a press right after the rows have moved', () => {
  const press = (button: 'accept' | 'decline', key: string) =>
    fireEvent.press(screen.getByTestId(`notification-${button}-${key}`));
  const request = (userID: string) => `friend_request_received:${userID}`;
  const changeMe = async (me: Record<string, unknown>) => {
    await act(() => Onyx.merge(ONYXKEYS.USER_DATA_LIST, {[ME]: me} as never));
    await settleTurns();
  };
  const accept = jest.mocked(Friends.acceptFriendRequest);
  const decline = jest.mocked(Friends.deleteFriendRequest);

  // Stands still unless a test moves it.
  let clock = 0;
  let clockSpy: jest.SpyInstance;
  beforeEach(() => {
    clock = 0;
    clockSpy = jest.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => clockSpy.mockRestore());

  it('does not answer the row that took the place of another', async () => {
    await open({
      me: {
        friend_requests: {ann: 'received', bob: 'received', cat: 'received'},
      },
      data: list([]),
    });
    // The rows have only just come, and that's no reason to wait.
    press('decline', request('ann'));
    expect(decline).toHaveBeenCalledWith('ann');
    await changeMe({friend_requests: {ann: null}});

    clock = 399;
    press('decline', request('bob'));
    press('accept', request('bob'));
    expect(decline).toHaveBeenCalledTimes(1);
    expect(accept).not.toHaveBeenCalled();
    // They look as they do at any other time.
    expect(
      screen.getByTestId(`notification-decline-${request('bob')}`).props
        .accessibilityState,
    ).toMatchObject({disabled: false});

    clock = 400;
    press('decline', request('bob'));
    press('accept', request('cat'));
    expect(decline).toHaveBeenLastCalledWith('bob');
    expect(accept).toHaveBeenCalledWith('cat');
  });

  it('counts from the change, whenever the row leaves', async () => {
    const invite = (id: string) => ({
      session_id: id,
      invited_by: 'kuba',
      invited_at: NOW,
      name: 'Quiz',
    });
    await open({
      me: {session_invites: {s1: invite('s1'), s2: invite('s2')}},
      data: list([]),
    });
    press('decline', 'session_invite:s1');
    // It takes the server a second to answer.
    clock = 1000;
    await changeMe({session_invites: {s1: null}});
    clock = 1399;
    press('decline', 'session_invite:s2');
    expect(declineSessionInvite).toHaveBeenCalledTimes(1);
    clock = 1400;
    press('decline', 'session_invite:s2');
    expect(declineSessionInvite).toHaveBeenCalledTimes(2);
  });

  it('waits again for a row that comes, and for a new order', async () => {
    await open({me: {friend_requests: {bob: 'received'}}, data: list([])});
    clock = 1000;
    await changeMe({friend_requests: {ann: 'received'}});
    press('accept', request('bob'));
    clock = 1300;
    await changeMe({friend_requests: {cat: 'received'}});
    clock = 1699;
    press('accept', request('bob'));
    expect(accept).not.toHaveBeenCalled();
    clock = 1700;
    press('accept', request('bob'));
    expect(accept).toHaveBeenCalledTimes(1);

    // The same rows. The record of one says it's the latest.
    clock = 3000;
    const latest = record(TYPE.FRIEND_REQUEST_RECEIVED, 1, {
      actor_id: 'cat',
      key: request('cat'),
    });
    await act(() =>
      Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items: {[latest.id]: latest}}),
    );
    await settleTurns();
    press('accept', request('ann'));
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it('waits when an error line above comes or goes', async () => {
    await open({
      me: {friend_requests: {ann: 'received', bob: 'received'}},
      data: list([]),
    });
    const changeAnn = async (metadata: Record<string, unknown> | null) => {
      await act(() =>
        Onyx.merge(ONYXKEYS.FRIENDS_METADATA, {ann: metadata} as never),
      );
      await settleTurns();
    };
    clock = 1000;
    await changeAnn({pendingAction: 'update', errors: {e1: 'No'}});
    clock = 1250;
    press('decline', request('bob'));
    clock = 3000;
    await changeAnn(null);
    clock = 3250;
    press('decline', request('bob'));
    expect(decline).not.toHaveBeenCalled();
    clock = 3400;
    press('decline', request('bob'));
    expect(decline).toHaveBeenCalledWith('bob');
  });

  it('is taken when the rows are where they were', async () => {
    await open({me: {friend_requests: {bob: 'received'}}, data: list([])});
    clock = 1000;
    // News below, and a name for somebody who had none.
    const news = accepted(1, 'terka');
    await act(() =>
      Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items: {[news.id]: news}}),
    );
    await act(() =>
      Onyx.merge(ONYXKEYS.USER_DATA_LIST, {bob: profile('Bob')} as never),
    );
    await settleTurns();
    press('accept', request('bob'));
    expect(accept).toHaveBeenCalledTimes(1);
  });
});

describe('a group', () => {
  const OTHER_ID = '-Ngroup00000000000zz';
  const users = {kuba: profile('Kuba'), terka: profile('Terka')};
  const params = {groupId: GROUP_ID, groupName: 'The old name'};
  const groups: GroupList = {
    groups: {[GROUP_ID]: buildGroupListItem()},
    invites: {
      [OTHER_ID]: {
        name: 'Vinaři',
        icon: 'wine',
        invited_by: 'terka',
        invited_at: NOW,
      },
    },
  };
  const joined = () =>
    record(TYPE.GROUP_MEMBER_JOINED, 20, {actor_id: 'kuba', params});
  const data = () =>
    list([
      record(TYPE.GROUP_INVITE, 10, {
        actor_id: 'terka',
        key: `group_invite:${OTHER_ID}`,
        params: {groupId: OTHER_ID, groupName: 'Vinaři'},
      }),
      joined(),
      record(TYPE.GROUP_ROLE_CHANGED, 30, {
        params: {...params, role: 'admin'},
      }),
      // Somebody joined a group the user has left since.
      record(TYPE.GROUP_MEMBER_JOINED, 40, {
        actor_id: 'kuba',
        params: {groupId: '-Ngroup0000000000out', groupName: 'Gone'},
      }),
    ]);

  it("has its invite among what waits, and its news under today's name", async () => {
    await open({users, groups, data: data()});
    expect(texts()).toEqual([
      'Waiting for you · 1',
      'Terka',
      'Invited you to Vinaři',
      'Join',
      'New · 2',
      'Kuba',
      'Joined Pivaři',
      'Kiroku',
      "You're an admin of Pivaři now.",
    ]);
  });

  it('is opened by its news, and the join screen by its invite', async () => {
    const news = joined();
    await open({users, groups, data: list([news])});
    fireEvent.press(screen.getByTestId(`notification-${news.id}`));
    expect(mockedNavigate).toHaveBeenLastCalledWith(
      ROUTES.GROUP.getRoute(GROUP_ID),
    );
    fireEvent.press(screen.getByLabelText('Join Vinaři, Terka'));
    expect(mockedNavigate).toHaveBeenLastCalledWith(
      ROUTES.GROUP_INVITED.getRoute(OTHER_ID),
    );
    // The button only opens the screen that asks.
    expect(respondToGroupInvite).not.toHaveBeenCalled();
    fireEvent.press(
      screen.getByLabelText('Decline the invite to Vinaři, Terka'),
    );
    expect(respondToGroupInvite).toHaveBeenCalledWith(OTHER_ID, false);
  });

  it('can be looked at offline, and not declined', async () => {
    mockIsOffline = true;
    await open({users, groups, data: list([])});
    const key = `group_invite:${OTHER_ID}`;
    fireEvent.press(screen.getByTestId(`notification-decline-${key}`));
    expect(respondToGroupInvite).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId(`notification-accept-${key}`));
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_INVITED.getRoute(OTHER_ID),
    );
  });

  it('has nothing here while groups are off', async () => {
    await open({users, data: data()});
    expect(texts().join()).not.toMatch(/Pivaři|Vinaři|Gone|old name/);
  });
});

describe.each([
  // [the row's own, the button's, whether the button works offline]
  [undefined, undefined, true],
  [true, undefined, false],
  [false, undefined, true],
  [true, false, true],
  [undefined, true, false],
  [false, true, false],
])('offline, with the row at %s and a button at %s', (row, button, works) => {
  it(`the button ${works ? 'works' : 'is off'}`, async () => {
    mockIsOffline = true;
    const onAccept = jest.fn();
    const onDecline = jest.fn();
    await Onyx.clear();
    render(
      <WaitingNotificationRow
        profile={undefined}
        notification={{
          type: TYPE.FRIEND_REQUEST_RECEIVED,
          key: 'x:1',
          text: 'Asks',
          needsNetwork: row,
          accept: {
            text: 'Yes',
            accessibilityLabel: 'Yes',
            onPress: onAccept,
            needsNetwork: button,
          },
          decline: {accessibilityLabel: 'No', onPress: onDecline},
        }}
        onAnswer={giveAnswer => giveAnswer()}
      />,
    );
    fireEvent.press(screen.getByTestId('notification-accept-x:1'));
    expect(onAccept).toHaveBeenCalledTimes(works ? 1 : 0);
    // The other button goes by the row alone.
    fireEvent.press(screen.getByTestId('notification-decline-x:1'));
    expect(onDecline).toHaveBeenCalledTimes(row ? 0 : 1);
  });
});

describe('the newest page', () => {
  const users = {terka: profile('Terka'), ben: profile('Ben')};
  const NEWS = 'Accepted your friend request';

  it('comes behind what the device holds', async () => {
    const [missed, held] = [accepted(20, 'ben'), accepted(35, 'terka')];
    const page = hold(answerList(list([missed, held], {seen_at: 1})));
    serve({newest: page.answer});
    await open({users, data: list([held], {seen_at: 1})});
    expect(texts()).toEqual(['New · 1', 'Terka', NEWS]);
    await page.release();
    expect(texts()).toEqual(['New · 2', 'Ben', NEWS, 'Terka', NEWS]);
    expect(pages()).toEqual([NEWEST]);
  });

  it('completes a list that only a live notification has started', async () => {
    const live = accepted(1, 'terka');
    const old = accepted(300, 'ben');
    const page = hold(
      answerList(list([live, old], {seen_at: NOW - 60 * MINUTE})),
    );
    serve({newest: page.answer});
    await open({users, data: {items: {[live.id]: live}}});
    expect(texts()).toEqual(['New · 1', 'Terka', NEWS]);
    await page.release();
    // The device didn't know when the list was last opened. The page did.
    expect(texts()).toEqual(['New · 1', 'Terka', NEWS, 'Earlier', 'Ben', NEWS]);
  });

  it('is waited for when another device has only said "seen"', async () => {
    const page = hold(
      answerList(list([accepted(35, 'terka')], {seen_at: NOW})),
    );
    serve({newest: page.answer});
    await open({users, data: {seen_at: NOW}});
    expect(screen.queryByText(/./)).toBeNull();
    expect(listItems()).toHaveLength(8);
    await page.release();
    expect(texts()).toEqual(['Terka', NEWS]);
  });

  it('is read once, whatever comes of it', async () => {
    serve({newest: refuse('500')});
    const {rerender} = await open({
      users,
      data: list([accepted(35, 'terka')], {seen_at: NOW}),
    });
    await rerender();
    // There is a list to show, so the failure is not worth a word.
    expect(texts()).toEqual(['Terka', NEWS]);
    expect(pages()).toEqual([NEWEST]);
  });
});

/**
 * Nothing is laid out in a test, so the sizes a device would report are given by
 * hand: rows of 72 in a window of 600, scrolled to the end. The spinner after
 * the last row takes 44 and the button 52, and a new height is reported each
 * time either comes or goes. That's what makes the real `VirtualizedList` ask
 * for more again.
 */
async function sitAtTheEnd(rounds: number) {
  const listView = () => screen.getByTestId('notifications-list');
  const getHeight = () => {
    const rows = listItems().length * 72;
    if (screen.queryByTestId('notifications-loading-more')) {
      return rows + 44;
    }
    return screen.queryByText('Refresh') ? rows + 52 : rows;
  };
  let height = getHeight();
  fireEvent(listView(), 'layout', {
    nativeEvent: {layout: {x: 0, y: 0, width: 390, height: 600}},
  });
  fireEvent(listView(), 'contentSizeChange', 390, height);
  fireEvent.scroll(listView(), {
    nativeEvent: {
      contentOffset: {x: 0, y: Math.max(height - 600, 0)},
      contentSize: {width: 390, height},
      layoutMeasurement: {width: 390, height: 600},
    },
  });
  for (let round = 0; round < rounds; round += 1) {
    // eslint-disable-next-line no-await-in-loop -- one tick after another
    await act(async () => {
      await new Promise<void>(resolve => {
        setTimeout(resolve, 5);
      });
    });
    if (getHeight() !== height) {
      height = getHeight();
      fireEvent(listView(), 'contentSizeChange', 390, height);
    }
  }
}

describe('older pages', () => {
  const users = {terka: profile('Terka')};
  const rows = (count: number, from = 1) =>
    Array.from({length: count}, (_, index) => accepted(index + from, 'terka'));
  /** Late enough for the screen to have shown that it's loading. */
  const refuseLate = () =>
    new Promise<never>((_resolve, reject) => {
      setTimeout(
        () => reject(new HttpsError({message: 'Interrupted', status: '500'})),
        15,
      );
    });

  it('come unasked while there are too few rows for a screen', async () => {
    serve({older: answerMerge(list(rows(5, 100)))});
    await open({
      users,
      data: list(rows(9), {seen_at: NOW, next_cursor: 'c1'}),
    });
    expect(pages()).toEqual([NEWEST, 'c1']);
    expect(listItems()).toHaveLength(14);
    expect(screen.queryByText('Refresh')).toBeNull();
  });

  it('come once for each time the end is reached', async () => {
    serve({
      older: async () => {
        const cursor = `c${pages().length}`;
        await Onyx.merge(
          ONYXKEYS.NOTIFICATIONS,
          list(rows(15, pages().length * 100), {next_cursor: cursor}),
        );
        return {jsonCode: 200};
      },
    });
    await open({
      users,
      data: list(rows(15), {seen_at: NOW, next_cursor: 'c1'}),
    });
    expect(pages()).toEqual([NEWEST]);
    const reachTheEnd = async () => {
      fireEvent(screen.getByTestId('notifications-list'), 'endReached');
      await settleTurns();
    };
    await reachTheEnd();
    expect(pages()).toEqual([NEWEST, 'c1']);
    await reachTheEnd();
    expect(pages()).toEqual([NEWEST, 'c1', 'c2']);
  });

  it('stop after a failure, however long somebody sits at the end', async () => {
    serve({older: refuseLate});
    await open({
      users,
      data: list(rows(8), {seen_at: NOW, next_cursor: 'c1'}),
    });
    await sitAtTheEnd(60);
    expect(pages()).toEqual([NEWEST, 'c1']);
  });

  it('come after a failure when somebody asks, by a button that shows it', async () => {
    serve({older: refuse('500')});
    await open({
      users,
      data: list(rows(8), {seen_at: NOW, next_cursor: 'c1'}),
    });
    expect(isBusy()).toBe(false);

    const page = hold(answerMerge(list(rows(5, 100))));
    serve({older: page.answer});
    fireEvent.press(screen.getByText('Refresh'));
    await settleTurns();
    expect(isBusy()).toBe(true);
    // One at a time.
    expect(screen.queryByTestId('notifications-loading-more')).toBeNull();
    fireEvent.press(screen.getByText('Refresh'));
    await page.release();
    expect(pages()).toEqual([NEWEST, 'c1', 'c1']);
    expect(listItems()).toHaveLength(13);
    expect(screen.queryByText('Refresh')).toBeNull();
  });

  it('do not end in "nothing here yet" when they fail', async () => {
    // Everything on the newest page was answered long ago.
    serve({older: refuse('500')});
    const answered = record(TYPE.FRIEND_REQUEST_RECEIVED, 5, {
      actor_id: 'x',
      key: 'friend_request_received:x',
    });
    await open({data: list([answered], {next_cursor: 'c1'})});
    expect(screen.queryByText('Nothing here yet')).toBeNull();
    expect(screen.getByText('Refresh')).toBeTruthy();
  });

  it('are counted by the rows that are drawn', async () => {
    // Twelve records, enough for a screen, and none of them has a row.
    const hidden = Array.from({length: 12}, (_, index) =>
      accepted(index + 1, 'blocked'),
    );
    serve({older: answerMerge(list(rows(13, 100)))});
    await open({
      users,
      me: {blocked: {blocked: true}},
      data: list(hidden, {seen_at: NOW, next_cursor: 'c1'}),
    });
    expect(pages()).toEqual([NEWEST, 'c1']);
    expect(listItems()).toHaveLength(13);
  });

  it('bring the newest one along when app open replaced the list', async () => {
    const page = hold(answerMerge(list(rows(2, 300))));
    serve({older: page.answer});
    await open({
      users,
      data: list(rows(8), {seen_at: NOW, next_cursor: 'c1'}),
    });
    expect(pages()).toEqual([NEWEST, 'c1']);
    await act(() =>
      Onyx.set(
        ONYXKEYS.NOTIFICATIONS,
        list(rows(20), {seen_at: NOW, next_cursor: 'newer'}),
      ),
    );
    await page.release();
    expect(pages()).toEqual([NEWEST, 'c1', NEWEST]);
  });
});

describe('without a list on the device', () => {
  it('shows placeholders until the first page comes', async () => {
    const page = hold(answerList(list([accepted(5, 'terka')])));
    serve({newest: page.answer});
    await open({users: {terka: profile('Terka')}});
    expect(pages()).toEqual([NEWEST]);
    expect(screen.queryByText(/./)).toBeNull();
    expect(listItems()).toHaveLength(8);

    await page.release();
    expect(texts()).toEqual([
      'New · 1',
      'Terka',
      'Accepted your friend request',
    ]);
    expect(pages()).toEqual([NEWEST]);
  });

  it('says so when the first page fails, and that it is trying again', async () => {
    serve({newest: refuse('500')});
    await open({});
    expect(texts()).toEqual(['Oops, something went wrong!', 'Refresh']);

    const page = hold(answerList(list([])));
    serve({newest: page.answer});
    expect(isBusy()).toBe(false);
    fireEvent.press(screen.getByText('Refresh'));
    await settleTurns();
    expect(isBusy()).toBe(true);
    fireEvent.press(screen.getByText('Refresh'));
    await page.release();
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(pages()).toEqual([NEWEST, NEWEST]);
  });

  it('says so under what waits for an answer', async () => {
    serve({newest: refuse('500')});
    await open({
      users: {lucie: profile('Lucie')},
      me: {friend_requests: {lucie: 'received'}},
    });
    expect(texts()).toEqual([
      'Waiting for you · 1',
      'Lucie',
      'Wants to be friends',
      'Accept',
      'Refresh',
    ]);
    serve({newest: answerList(list([]))});
    fireEvent.press(screen.getByText('Refresh'));
    await settleTurns();
    expect(texts()).not.toContain('Refresh');
    expect(pages()).toEqual([NEWEST, NEWEST]);
  });

  it('does not claim there is nothing while offline', async () => {
    mockIsOffline = true;
    await open({});
    expect(pages()).toEqual([]);
    expect(texts()).toEqual(["You're offline"]);
  });
});

// The app and the API are deployed separately, so a build can meet a server
// that doesn't have the routes: app open brings no list, and both answer 404.
describe('on a server without notifications', () => {
  beforeEach(() => {
    serve({newest: refuse('404'), older: refuse('404'), seen: refuse('404')});
  });

  it('is an empty list, asked for once', async () => {
    await open({});
    expect(texts()).toEqual([
      'Nothing here yet',
      'Friend requests, session invites and news from Kiroku will show up here.',
    ]);
    expect(pages()).toEqual([NEWEST]);
    expect(seenCalls()).toEqual([]);
  });

  it('is told what was seen once at most', async () => {
    const users = {terka: profile('Terka')};
    await open({users, data: list([accepted(5, 'terka')])});
    expect(seenCalls().length).toBeLessThanOrEqual(1);
    const before = seenCalls().length;
    screen.unmount();
    render(<NotificationCenterScreen />);
    await settleTurns();
    expect(seenCalls()).toHaveLength(before);
  });

  it('still shows what waits for an answer', async () => {
    await open({
      users: {lucie: profile('Lucie')},
      me: {friend_requests: {lucie: 'received'}},
    });
    expect(texts()).toEqual([
      'Waiting for you · 1',
      'Lucie',
      'Wants to be friends',
      'Accept',
    ]);
    // No placeholder rows left under it.
    expect(listItems()).toHaveLength(2);
  });

  it('ends a pull to refresh', async () => {
    await open({});
    const {onRefresh} = screen.getByTestId('notifications-list').props as {
      onRefresh: () => void;
    };
    const isRefreshing = () =>
      (
        screen.getByTestId('notifications-list').props as {
          refreshing: boolean;
        }
      ).refreshing;
    act(() => onRefresh());
    expect(isRefreshing()).toBe(true);
    await settleTurns();
    expect(isRefreshing()).toBe(false);
    expect(pages()).toEqual([NEWEST, NEWEST]);
  });
});

it('is not found while the feature is off', async () => {
  await open({isEnabled: false, data: list([])});
  expect(texts()).toEqual(['Not found']);
  expect(pages()).toEqual([]);
});
