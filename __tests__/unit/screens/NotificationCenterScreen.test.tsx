/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * The list behind the bell, on real Onyx, with the API and the hooks that need
 * a device or a signed-in user stubbed.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import Navigation from '@libs/Navigation/Navigation';
import NotificationCenterScreen from '@screens/NotificationCenterScreen';
import * as Friends from '@userActions/Friends';
import {fetchUserProfiles} from '@userActions/Profile';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {NotificationRecord, NotificationsData} from '@src/types/onyx';

const ME = 'me';
const {TYPE} = CONST.NOTIFICATIONS;
const MINUTE = 60 * 1000;
const NOW = Date.now();

let mockIsOffline = false;
let mockIsFocused = true;
let mockIsVisible = true;
let mockOnReconnect: Array<() => void> = [];

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => mockIsFocused,
  useFocusEffect: () => undefined,
}));
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => mockIsVisible,
    hasFocus: () => true,
    onVisibilityChange: () => () => undefined,
  },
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
  default: ({onReconnect}: {onReconnect?: () => void} = {}) => {
    if (onReconnect) {
      mockOnReconnect.push(onReconnect);
    }
    return {isOffline: mockIsOffline};
  },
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
jest.mock('@userActions/SessionInvite', () => ({
  __esModule: true,
  default: jest.fn(() => Promise.resolve()),
}));
// The real ones animate on the native side, which isn't here. These keep what
// the test looks at: the label, the role, and that a disabled one does nothing.
type MockPressableProps = {
  children?: ReactNode;
  text?: string;
  onPress?: () => void;
  disabled?: boolean;
  isDisabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
};
function mockPressable({
  children,
  text,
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
      disabled={!!disabled || !!isDisabled}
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

const mockedRead = jest.mocked(API.makeRequestWithSideEffects);
const mockedWrite = jest.mocked(API.write);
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

const settle = () =>
  act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 30);
    });
  });

async function open({
  data,
  users = {},
  me = {},
  isEnabled = true,
}: {
  data?: NotificationsData;
  users?: Record<string, unknown>;
  me?: Record<string, unknown>;
  isEnabled?: boolean;
}) {
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {
      feature_flags: {
        NOTIFICATION_BELL: isEnabled,
        SHARED_SESSIONS: true,
        SESSION_OPS: true,
        SESSIONS_V2_SCHEMA: true,
      },
    },
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: {...profile('Me'), ...me}, ...users},
    ...(data && {[ONYXKEYS.NOTIFICATIONS]: data}),
  });
  const view = render(<NotificationCenterScreen />);
  await settle();
  return {
    rerender: () => view.rerender(<NotificationCenterScreen />),
  };
}

/** Everything in the list that is text, top to bottom. */
const texts = () =>
  screen
    .getAllByText(/./)
    .map(node => String(node.props.children))
    .filter(text => !/^\d+ (min|h)$/.test(text));

/** The times the screen has reported as seen. */
const seenCalls = () =>
  mockedWrite.mock.calls
    .filter(([command]) => command === WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN)
    .map(([, parameters]) => (parameters as {seenAt: number}).seenAt);

const pages = () =>
  mockedRead.mock.calls
    .filter(([command]) => command === READ_COMMANDS.OPEN_NOTIFICATIONS)
    .map(([, parameters]) => (parameters as {before?: string}).before);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  nextId = 0;
  mockIsOffline = false;
  mockIsFocused = true;
  mockIsVisible = true;
  mockOnReconnect = [];
  jest.clearAllMocks();
  mockedRead.mockReset();
  mockedRead.mockResolvedValue(undefined);
  mockedFetchProfiles.mockReset();
  mockedFetchProfiles.mockResolvedValue(undefined as never);
  // As the real one: what the device can know already goes in at once.
  mockedWrite.mockImplementation(((
    _command: string,
    _parameters: unknown,
    {optimisticData = []}: {optimisticData?: OnyxUpdate[]} = {},
  ) => {
    Onyx.update(optimisticData);
  }) as typeof API.write);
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
    await settle();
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
    mockIsVisible = false;
    const item = accepted(35, 'terka');
    const {rerender} = await open({users, data: list([item])});
    expect(seenCalls()).toEqual([]);
    mockIsVisible = true;
    rerender();
    await settle();
    expect(seenCalls()).toEqual([item.created_at]);
  });
});

describe('the rows', () => {
  it('are hidden until their person is known, and asked for at once', async () => {
    await open({
      data: list([accepted(1, 'ann'), accepted(2, 'bob')], {seen_at: NOW}),
    });
    expect(mockedFetchProfiles.mock.calls).toEqual([[['ann', 'bob']]]);
    // Both are gone: nothing to show, and nothing to wait for.
    expect(screen.getByText('Nothing here yet')).toBeTruthy();

    await act(() =>
      Onyx.merge(ONYXKEYS.USER_DATA_LIST, {bob: profile('Bob')} as never),
    );
    await settle();
    expect(texts()).toEqual(['Bob', 'Accepted your friend request']);
  });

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

  it('answer a request, also from somebody without a profile', async () => {
    await open({me: {friend_requests: {ann: 'received'}}, data: list([])});
    expect(screen.getByText('Someone')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Accept the friend request'));
    expect(Friends.acceptFriendRequest).toHaveBeenCalledWith('ann');
    fireEvent.press(screen.getByLabelText('Decline the friend request'));
    expect(Friends.deleteFriendRequest).toHaveBeenCalledWith('ann');
    // The buttons aren't the row.
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('cannot be answered twice, and say when an answer failed', async () => {
    await open({me: {friend_requests: {ann: 'received'}}, data: list([])});
    await act(() =>
      Onyx.merge(ONYXKEYS.FRIENDS_METADATA, {ann: {pendingAction: 'update'}}),
    );
    await settle();
    fireEvent.press(screen.getByLabelText('Accept the friend request'));
    expect(Friends.acceptFriendRequest).not.toHaveBeenCalled();

    await act(() =>
      Onyx.merge(ONYXKEYS.FRIENDS_METADATA, {ann: {errors: {'1': 'Failed'}}}),
    );
    await settle();
    expect(screen.getByText('Failed')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Accept the friend request'));
    expect(Friends.acceptFriendRequest).toHaveBeenCalledTimes(1);
  });
});

describe('without a list on the device', () => {
  it('shows placeholders until the first page comes', async () => {
    let answer: () => void = () => {};
    mockedRead.mockImplementation(
      () =>
        new Promise(resolve => {
          answer = () => {
            Onyx.set(ONYXKEYS.NOTIFICATIONS, list([accepted(5, 'terka')])).then(
              () => resolve({jsonCode: 200}),
            );
          };
        }),
    );
    await open({users: {terka: profile('Terka')}});
    expect(pages()).toEqual([undefined]);
    expect(screen.queryByText(/./)).toBeNull();
    expect(screen.getByTestId('notifications-list').props.data).toHaveLength(8);

    act(() => answer());
    await settle();
    expect(texts()).toEqual([
      'New · 1',
      'Terka',
      'Accepted your friend request',
    ]);
    expect(pages()).toEqual([undefined]);
  });

  it('says so when the first page fails, and tries again', async () => {
    mockedRead.mockRejectedValueOnce(
      new HttpsError({message: 'Interrupted', status: '500'}),
    );
    await open({});
    expect(screen.queryByText('Nothing here yet')).toBeNull();
    mockedRead.mockImplementationOnce(async () => {
      await Onyx.set(ONYXKEYS.NOTIFICATIONS, list([]));
      return {jsonCode: 200};
    });
    fireEvent.press(screen.getByText('Refresh'));
    await settle();
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(pages()).toEqual([undefined, undefined]);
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
    mockedRead.mockRejectedValue(
      new HttpsError({message: 'Not Found', status: '404'}),
    );
  });

  it('is an empty list, asked for once', async () => {
    await open({});
    expect(texts()).toEqual([
      'Nothing here yet',
      'Friend requests, session invites and news from Kiroku will show up here.',
    ]);
    expect(pages()).toEqual([undefined]);
    expect(seenCalls()).toEqual([]);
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
    expect(screen.getByTestId('notifications-list').props.data).toHaveLength(2);
  });

  it('ends a pull to refresh', async () => {
    await open({});
    act(() => {
      (
        screen.getByTestId('notifications-list').props as {
          onRefresh: () => void;
        }
      ).onRefresh();
    });
    const isRefreshing = () =>
      (
        screen.getByTestId('notifications-list').props as {
          refreshing: boolean;
        }
      ).refreshing;
    expect(isRefreshing()).toBe(true);
    await settle();
    expect(isRefreshing()).toBe(false);
    expect(pages()).toEqual([undefined, undefined]);
  });
});

it('is not found while the feature is off', async () => {
  await open({isEnabled: false, data: list([])});
  expect(texts()).toEqual(['Not found']);
  expect(pages()).toEqual([]);
});
