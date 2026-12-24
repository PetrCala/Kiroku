/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * A double tap on a row that leaves the list must not act on the row that takes
 * its place. The real screens and the real actions on real Onyx; only the
 * server is a stand-in, and it answers when a test says so.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import SessionInvitesCard from '@components/SessionInvitesCard';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import SeeBugsScreen from '@screens/Settings/Admin/SeeBugsScreen';
import SeeFeedbackScreen from '@screens/Settings/Admin/SeeFeedbackScreen';
import BlockedUsersScreen from '@screens/Settings/Privacy/BlockedUsersScreen';
import FriendRequestScreen from '@screens/Social/FriendRequestScreen';
import {respondToSessionInvite} from '@userActions/SharedSession';
import ONYXKEYS from '@src/ONYXKEYS';

const ME = 'me';

let mockIsOffline = false;

jest.mock('@context/global/FirebaseContext', () => ({
  __esModule: true,
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  __esModule: true,
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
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
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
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
  makeRequestWithSideEffects: jest.fn(() => new Promise(() => {})),
  write: jest.fn(),
}));
jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUserProfiles: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@userActions/User', () => ({
  __esModule: true,
  fetchUserNicknames: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@userActions/PushNotification', () => ({
  __esModule: true,
  requestPromptIfNeeded: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  getSharedSessionErrorKind: jest.fn(),
  respondToSessionInvite: jest.fn(() => new Promise(() => {})),
}));
// The real ones animate on the native side, which isn't here. These keep what
// the test looks at: the label, and that a disabled one does nothing.
type MockPressableProps = {
  children?: ReactNode;
  text?: string;
  onPress?: () => void;
  disabled?: boolean;
  isDisabled?: boolean;
  testID?: string;
};
function mockPressable({
  children,
  text,
  onPress,
  disabled,
  isDisabled,
  testID,
}: MockPressableProps) {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ElementType;
    Text: React.ElementType;
  }>('react-native');
  return (
    <Pressable
      accessibilityRole="button"
      disabled={!!disabled || !!isDisabled}
      onPress={onPress}
      testID={testID ?? (text ? undefined : 'icon-button')}>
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
jest.mock('@components/MenuItem', () => {
  const {Text, View} = jest.requireActual<{
    Text: React.ElementType;
    View: React.ElementType;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      description,
      rightComponent,
    }: {
      description: string;
      rightComponent: ReactNode;
    }) => (
      <View>
        <Text>{description}</Text>
        {rightComponent}
      </View>
    ),
  };
});
jest.mock('@components/MessagesRow', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({messages}: {messages: Record<string, string>}) => (
      <Text>{Object.values(messages).join()}</Text>
    ),
  };
});
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: ReactNode}) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: ReactNode}) => children,
}));
jest.mock('@components/Section', () => ({
  __esModule: true,
  default: ({children}: {children: ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SupporterBadge', () => ({
  __esModule: true,
  SupporterBadgeForUser: () => null,
}));

const mockedWrite = jest.mocked(API.write);

type Written = {
  command: string;
  parameters: Record<string, unknown>;
  successData: OnyxUpdate[];
  failureData: OnyxUpdate[];
};
let written: Written[] = [];

const settle = () =>
  act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 20);
    });
  });

/** The server's answer to the write with this number, first is 0. */
async function answer(index: number, kind: 'successData' | 'failureData') {
  await act(() => Onyx.update(written[index][kind]));
  await settle();
}

/** Whom the calls were about, in the order they went out. */
const sentTo = (command: string, parameter: string) =>
  written
    .filter(call => call.command === command)
    .map(call => call.parameters[parameter]);

// Stands still unless a test moves it.
let clock = 0;

/** A tap on the topmost button of that name, this long after the first tap. */
async function tapFirst(button: string | RegExp, at: number) {
  clock = at;
  const [first] = [
    ...screen.queryAllByText(button),
    ...screen.queryAllByTestId(button),
  ];
  if (first) {
    fireEvent.press(first);
  }
  await settle();
}

const profile = (name: string) => ({
  profile: {display_name: name, photo_url: ''},
});
const PEOPLE = {
  ann: profile('Ann'),
  bob: profile('Bob'),
  cat: profile('Cat'),
};

async function open(screenToOpen: ReactNode, data: Record<string, unknown>) {
  await Onyx.multiSet(data as Parameters<typeof Onyx.multiSet>[0]);
  render(screenToOpen as React.ReactElement);
  await settle();
}
const openWithMe = (screenToOpen: ReactNode, me: Record<string, unknown>) =>
  open(screenToOpen, {
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: {...profile('Me'), ...me}, ...PEOPLE},
  });

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

let clockSpy: jest.SpyInstance;
beforeEach(async () => {
  mockIsOffline = false;
  written = [];
  jest.mocked(respondToSessionInvite).mockClear();
  mockedWrite.mockReset();
  mockedWrite.mockImplementation(((
    command: string,
    parameters: Record<string, unknown>,
    onyxData: Record<string, OnyxUpdate[]> = {},
  ) => {
    written.push({
      command,
      parameters,
      successData: onyxData.successData ?? [],
      failureData: onyxData.failureData ?? [],
    });
    Onyx.update(onyxData.optimisticData ?? []);
  }) as typeof API.write);
  await Onyx.clear();
  clock = 0;
  clockSpy = jest.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => clockSpy.mockRestore());

/** How long after the first tap of a double tap the second one lands. */
const GAPS = [120, 250];
/** By then it's a tap of its own. */
const LATER = 450;

describe('the friend requests', () => {
  const removed = () =>
    sentTo(WRITE_COMMANDS.DELETE_FRIEND_REQUEST, 'otherUserId');
  const accepted = () =>
    sentTo(WRITE_COMMANDS.ACCEPT_FRIEND_REQUEST, 'fromUserId');

  describe.each([
    ['Remove', 'received'],
    ['Cancel', 'sent'],
  ])('%s', (button, status) => {
    const requests = {friend_requests: {ann: status, bob: status, cat: status}};

    it.each(GAPS)('takes one request at a double tap, %i ms', async gap => {
      await openWithMe(<FriendRequestScreen />, requests);
      await tapFirst(button, 0);
      // Gone at once, before the server has said anything.
      expect(screen.queryByText('Ann')).toBeNull();
      await tapFirst(button, gap);
      expect(removed()).toEqual(['ann']);
      expect(screen.getByText('Bob')).toBeTruthy();

      await tapFirst(button, LATER);
      expect(removed()).toEqual(['ann', 'bob']);
    });

    it('does not wait again when the server answers', async () => {
      await openWithMe(<FriendRequestScreen />, requests);
      await tapFirst(button, 0);
      clock = LATER;
      await answer(0, 'successData');
      await tapFirst(button, LATER + 1);
      expect(removed()).toEqual(['ann', 'bob']);
    });

    it('waits when a refused one comes back', async () => {
      await openWithMe(<FriendRequestScreen />, requests);
      await tapFirst(button, 0);
      clock = 1000;
      await answer(0, 'failureData');
      expect(screen.getByText('Ann')).toBeTruthy();
      await tapFirst(button, 1100);
      expect(removed()).toEqual(['ann']);
      await tapFirst(button, 1400);
      expect(removed()).toEqual(['ann', 'ann']);
    });
  });

  it.each(GAPS)('accepts one person at a double tap, %i ms', async gap => {
    await openWithMe(<FriendRequestScreen />, {
      friend_requests: {ann: 'received', bob: 'received'},
    });
    await tapFirst('Accept', 0);
    // The row stays until the server has said yes.
    expect(screen.getByText('Ann')).toBeTruthy();
    await tapFirst('Accept', gap);
    expect(accepted()).toEqual(['ann']);

    // It leaves just as somebody taps.
    clock = 1000;
    await answer(0, 'successData');
    expect(screen.queryByText('Ann')).toBeNull();
    await tapFirst('Accept', 1000 + gap);
    expect(accepted()).toEqual(['ann']);
    await tapFirst('Accept', 1000 + LATER);
    expect(accepted()).toEqual(['ann', 'bob']);
  });

  it('waits when an error above is closed', async () => {
    await openWithMe(<FriendRequestScreen />, {
      friend_requests: {ann: 'received', bob: 'received'},
    });
    await tapFirst('Accept', 0);
    // The error is a line under Ann's row, so Bob's moves down.
    clock = 1000;
    await answer(0, 'failureData');
    const removeBob = () => fireEvent.press(screen.getAllByText('Remove')[1]);
    clock = 1250;
    removeBob();
    expect(removed()).toEqual([]);

    // And up again once it's closed.
    clock = 3000;
    await act(() => Onyx.merge(ONYXKEYS.FRIENDS_METADATA, {ann: null}));
    await settle();
    clock = 3250;
    removeBob();
    expect(removed()).toEqual([]);
    clock = 3000 + LATER;
    removeBob();
    expect(removed()).toEqual(['bob']);
  });

  it('does not take both answers for one person', async () => {
    await openWithMe(<FriendRequestScreen />, {
      friend_requests: {ann: 'received'},
    });
    await tapFirst('Accept', 0);
    await tapFirst('Remove', 1000);
    expect(accepted()).toEqual(['ann']);
    expect(removed()).toEqual([]);
  });

  it('sends one call offline, where the row stays', async () => {
    mockIsOffline = true;
    await openWithMe(<FriendRequestScreen />, {
      friend_requests: {ann: 'received', bob: 'received'},
    });
    await tapFirst('Remove', 0);
    expect(screen.getByText('Ann')).toBeTruthy();
    await tapFirst('Remove', 1000);
    expect(removed()).toEqual(['ann']);
  });

  it('lets a request that is still being sent be cancelled', async () => {
    await open(<FriendRequestScreen />, {
      [ONYXKEYS.USER_DATA_LIST]: {
        [ME]: {friend_requests: {ann: 'sent'}},
        ...PEOPLE,
      },
      [ONYXKEYS.FRIENDS_METADATA]: {ann: {pendingAction: 'add'}},
    });
    await tapFirst('Cancel', 0);
    expect(removed()).toEqual(['ann']);
  });

  it('does not cancel a request that moved up from below', async () => {
    await openWithMe(<FriendRequestScreen />, {
      friend_requests: {ann: 'received', bob: 'sent'},
    });
    await tapFirst('Remove', 0);
    await tapFirst('Cancel', 250);
    expect(removed()).toEqual(['ann']);
  });
});

describe('the blocked people', () => {
  it.each(GAPS)('unblocks one person at a double tap, %i ms', async gap => {
    const unblocked = () => sentTo(WRITE_COMMANDS.UNBLOCK_USER, 'otherUserId');
    await openWithMe(<BlockedUsersScreen />, {
      blocked: {ann: true, bob: true},
    });
    await tapFirst('Unblock', 0);
    expect(screen.queryByText('Ann')).toBeNull();
    await tapFirst('Unblock', gap);
    expect(unblocked()).toEqual(['ann']);
    expect(screen.getByText('Bob')).toBeTruthy();
    await tapFirst('Unblock', LATER);
    expect(unblocked()).toEqual(['ann', 'bob']);
  });
});

describe('the invites on Home', () => {
  const invite = (id: string, invitedAt: number) => ({
    session_id: id,
    invited_by: 'ann',
    invited_at: invitedAt,
    name: id,
  });

  it.each(GAPS)('declines one at a double tap, %i ms', async gap => {
    const declined = () =>
      jest.mocked(respondToSessionInvite).mock.calls.map(([id]) => id);
    await openWithMe(<SessionInvitesCard />, {
      session_invites: {
        s1: invite('s1', 3),
        s2: invite('s2', 2),
        s3: invite('s3', 1),
      },
    });
    fireEvent.press(screen.getByTestId('session-invites-card-toggle'));
    const decline = /^session-invite-decline-/;
    await tapFirst(decline, 0);
    expect(screen.queryByTestId('session-invite-s1')).toBeNull();
    await tapFirst(decline, gap);
    expect(declined()).toEqual(['s1']);
    await tapFirst(decline, LATER);
    expect(declined()).toEqual(['s1', 's2']);
  });
});

describe('the lists for admins', () => {
  const report = (text: string) => ({user_id: 'ann', submit_time: 1, text});

  it.each(GAPS)('delete one bug report at a double tap, %i ms', async gap => {
    const removed = () => sentTo(WRITE_COMMANDS.REMOVE_BUG, 'bugId');
    await open(<SeeBugsScreen />, {
      [ONYXKEYS.BUG_LIST]: {b1: report('one'), b2: report('two')},
    });
    await tapFirst('icon-button', 0);
    expect(screen.queryByText('one')).toBeNull();
    await tapFirst('icon-button', gap);
    expect(removed()).toEqual(['b1']);
    await tapFirst('icon-button', LATER);
    expect(removed()).toEqual(['b1', 'b2']);
  });

  it.each(GAPS)('delete one feedback at a double tap, %i ms', async gap => {
    const removed = () => sentTo(WRITE_COMMANDS.REMOVE_FEEDBACK, 'feedbackId');
    await open(<SeeFeedbackScreen />, {
      [ONYXKEYS.FEEDBACK_LIST]: {f1: report('one'), f2: report('two')},
    });
    await tapFirst('icon-button', 0);
    expect(screen.queryByText('one')).toBeNull();
    await tapFirst('icon-button', gap);
    expect(removed()).toEqual(['f1']);
    await tapFirst('icon-button', LATER);
    expect(removed()).toEqual(['f1', 'f2']);
  });
});
