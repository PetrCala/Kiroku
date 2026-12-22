/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The people in a shared session (Sessions v2 W6a, RFC §4.4, §7): everyone in
 * it, the host marked, the people invited shown apart, a friend request on
 * the rows of people the user isn't friends with, and inviting more people
 * when the user may. For the host (W6b), what they can do about each person,
 * and who may invite; nobody else sees any of it.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import React from 'react';
import type {ValueOf} from 'type-fest';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import Navigation from '@libs/Navigation/Navigation';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import SessionMembersScreen from '@screens/SharedSession/SessionMembersScreen';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, SharedSession, UserData} from '@src/types/onyx';

const SESSION_ID = '-Nshared1';
const HOST = 'uid-host';
const ME = 'uid-me';
const FRIEND = 'uid-friend';
const STRANGER = 'uid-stranger';
const INVITED = 'uid-invited';
const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}`;

let mockOnyx: Record<string, unknown> = {};
let mockIsOffline = false;
let mockIsEnabled = true;
let mockUserData: Partial<UserData> | undefined;
let mockStored: Record<string, Partial<DrinkingSession>> | undefined;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-me'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, name) =>
          name === 'createMenuPositionSidebar' ? () => ({}) : {},
      },
    ),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({cardBG: '#ffffff', border: '#000000'}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  dismissSessionOpRejection: jest.fn(),
  removeSessionMember: jest.fn(),
  setMembersCanInvite: jest.fn(),
  transferSessionAdmin: jest.fn(),
}));
// The menu on a person: its items while it is open. The questions after it,
// by their title.
type MenuProps = {
  isVisible: boolean;
  headerText: string;
  menuItems: Array<{text: string; onSelected: () => void}>;
};
let mockMenu: MenuProps | undefined;
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => {
    mockMenu = props;
    return null;
  },
}));
type ConfirmProps = {title: string; isVisible: boolean; onConfirm: () => void};
const mockConfirms: Record<string, ConfirmProps> = {};
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ConfirmProps) => {
    mockConfirms[props.title] = props;
    return null;
  },
}));
jest.mock('@components/MenuItem', () => ({
  __esModule: true,
  default: ({rightComponent}: {rightComponent?: React.ReactNode}) =>
    rightComponent ?? null,
}));
type SwitchProps = {isOn: boolean; onToggle: (isOn: boolean) => void};
let mockSwitch: SwitchProps | undefined;
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: (props: SwitchProps) => {
    mockSwitch = props;
    return null;
  },
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Section', () => {
  const {Text, View} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    View: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      title,
      children,
    }: {
      title: string;
      children: React.ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
  };
});
// The friend request button is the search's own; the row only owes it the
// right person and their pending request.
jest.mock('@components/Search/SendFriendRequestButton', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      userTo,
      requestStatus,
    }: {
      userTo: string;
      requestStatus?: string;
    }) => (
      <Text testID={`friend-request-${userTo}`}>{requestStatus ?? 'none'}</Text>
    ),
  };
});

jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <Text testID="not-found" />};
});
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {__esModule: true, default: Text};
});
type StandInProps = {
  onPress?: () => void;
  testID?: string;
};
type ButtonStandInProps = StandInProps & {text?: string; isDisabled?: boolean};
type PressableStandInProps = StandInProps & {
  disabled?: boolean;
  children?: React.ReactNode;
};
jest.mock('@components/Button', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({onPress, testID, text, isDisabled}: ButtonStandInProps) => (
      <Text
        testID={testID}
        onPress={isDisabled ? undefined : onPress}
        accessibilityState={{disabled: !!isDisabled}}>
        {text}
      </Text>
    ),
  };
});
jest.mock('@components/Pressable', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      disabled,
      children,
    }: PressableStandInProps) => (
      <Text
        testID={testID}
        onPress={disabled ? undefined : onPress}
        accessibilityState={{disabled: !!disabled}}>
        {children}
      </Text>
    ),
  };
});

function member(
  role: ValueOf<typeof CONST.SESSION.MEMBER_ROLE>,
  status: ValueOf<typeof CONST.SESSION.MEMBER_STATUS>,
  joinedAt = 1,
) {
  return {role, status, joined_at: joinedAt, invited_at: joinedAt};
}

function doc(overrides: Partial<SharedSession> = {}): SharedSession {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: 1,
    end_time: 1,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: HOST,
    members: {
      [HOST]: member(
        CONST.SESSION.MEMBER_ROLE.ADMIN,
        CONST.SESSION.MEMBER_STATUS.ACTIVE,
      ),
      [ME]: member(
        CONST.SESSION.MEMBER_ROLE.MEMBER,
        CONST.SESSION.MEMBER_STATUS.ACTIVE,
        2,
      ),
      [FRIEND]: member(
        CONST.SESSION.MEMBER_ROLE.MEMBER,
        CONST.SESSION.MEMBER_STATUS.ACTIVE,
        3,
      ),
      [STRANGER]: member(
        CONST.SESSION.MEMBER_ROLE.MEMBER,
        CONST.SESSION.MEMBER_STATUS.ACTIVE,
        4,
      ),
      [INVITED]: member(
        CONST.SESSION.MEMBER_ROLE.MEMBER,
        CONST.SESSION.MEMBER_STATUS.INVITED,
        5,
      ),
    },
    member_profiles: {
      [HOST]: {display_name: 'Hana', photo_url: ''},
      [ME]: {display_name: 'Me', photo_url: ''},
      [FRIEND]: {display_name: 'Filip', photo_url: ''},
      [STRANGER]: {display_name: 'Stanislav', photo_url: ''},
      [INVITED]: {display_name: 'Iva', photo_url: ''},
    },
    ...overrides,
  };
}

function membersScreen() {
  const props = {
    route: {params: {sessionId: SESSION_ID}},
    navigation: {},
  } as unknown as React.ComponentProps<typeof SessionMembersScreen>;
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <SessionMembersScreen {...props} />;
}

function renderScreen() {
  return render(membersScreen());
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOnyx = {[SHARED_KEY]: doc()};
  mockIsOffline = false;
  mockIsEnabled = true;
  mockStored = undefined;
  mockMenu = undefined;
  mockSwitch = undefined;
  mockUserData = {
    friends: {[FRIEND]: true},
    friend_requests: {[STRANGER]: CONST.FRIEND_REQUEST_STATUS.SENT},
  };
});

describe('SessionMembersScreen', () => {
  it('is not found while shared sessions are off', () => {
    mockIsEnabled = false;
    renderScreen();
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });

  it('reads the shared session when it opens', () => {
    renderScreen();
    expect(useOpenSharedSession).toHaveBeenCalledWith(SESSION_ID, true);
  });

  it('lists the people in the session, the host marked, and the invited apart', () => {
    renderScreen();
    expect(
      screen.getByText('sharedSessionLive.membersScreen.inSession:{"count":4}'),
    ).toBeTruthy();
    expect(
      screen.getByText('sharedSessionLive.membersScreen.invited:{"count":1}'),
    ).toBeTruthy();
    expect(screen.getByTestId(`session-member-role-${HOST}`)).toHaveTextContent(
      'sharedSessionLive.membersScreen.host',
    );
    expect(screen.getByTestId(`session-member-role-${ME}`)).toHaveTextContent(
      'sharedSessionLive.drinkOwner.you',
    );
    expect(
      screen.getByTestId(`session-member-role-${INVITED}`),
    ).toHaveTextContent('sharedSessionLive.membersScreen.notAnswered');
  });

  it('puts the crown on the host alone', () => {
    renderScreen();
    expect(screen.getAllByTestId('session-host-crown')).toHaveLength(1);
    expect(
      within(screen.getByTestId(`session-member-${HOST}`)).getByTestId(
        'session-host-crown',
      ),
    ).toBeTruthy();
  });

  it('offers a friend request only to people the user isn’t friends with', () => {
    renderScreen();
    expect(screen.queryByTestId(`friend-request-${ME}`)).toBeNull();
    expect(screen.queryByTestId(`friend-request-${FRIEND}`)).toBeNull();
    expect(screen.getByTestId(`friend-request-${STRANGER}`)).toHaveTextContent(
      CONST.FRIEND_REQUEST_STATUS.SENT,
    );
    expect(screen.getByTestId(`friend-request-${HOST}`)).toHaveTextContent(
      'none',
    );
  });

  it('invites more people when members may invite', () => {
    renderScreen();
    fireEvent.press(screen.getByTestId('session-members-invite'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_INVITE.getRoute(SESSION_ID),
    );
  });

  it('has no invite when only the host may invite, or the session ended', () => {
    mockOnyx = {[SHARED_KEY]: doc({members_can_invite: false})};
    const {unmount} = renderScreen();
    expect(screen.queryByTestId('session-members-invite')).toBeNull();
    unmount();

    mockOnyx = {[SHARED_KEY]: doc({ongoing: false})};
    renderScreen();
    expect(screen.queryByTestId('session-members-invite')).toBeNull();
  });

  it('waits for the session, and says so when offline', () => {
    mockOnyx = {};
    const {unmount} = renderScreen();
    expect(screen.getByTestId('session-members-loading')).toBeTruthy();
    expect(
      screen.queryByText('sharedSessionLive.membersScreen.offline'),
    ).toBeNull();
    unmount();

    mockIsOffline = true;
    renderScreen();
    expect(
      screen.getByText('sharedSessionLive.membersScreen.offline'),
    ).toBeTruthy();
  });
});

/** The same session with the user as its host. */
function myDoc(overrides: Partial<SharedSession> = {}): SharedSession {
  const theirs = doc();
  return doc({
    admin_uid: ME,
    members: {
      ...theirs.members,
      [ME]: {...theirs.members[ME], role: CONST.SESSION.MEMBER_ROLE.ADMIN},
      [HOST]: {...theirs.members[HOST], role: CONST.SESSION.MEMBER_ROLE.MEMBER},
    },
    ...overrides,
  });
}

const menuOn = (userID: string) =>
  screen.queryByTestId(`session-member-menu-${userID}`);

function choose(userID: string, text: string): void {
  fireEvent.press(screen.getByTestId(`session-member-menu-${userID}`));
  expect(mockMenu?.isVisible).toBe(true);
  act(() => mockMenu?.menuItems.find(item => item.text === text)?.onSelected());
}

describe('what the host can do about the people', () => {
  beforeEach(() => {
    mockOnyx = {[SHARED_KEY]: myDoc()};
  });

  it('is on everyone but themself', () => {
    renderScreen();
    expect(menuOn(ME)).toBeNull();
    [HOST, FRIEND, STRANGER, INVITED].forEach(userID =>
      expect(menuOn(userID)).toBeTruthy(),
    );
  });

  it('is nobody else’s to see', () => {
    mockOnyx = {[SHARED_KEY]: doc()};
    renderScreen();
    [ME, HOST, FRIEND, STRANGER, INVITED].forEach(userID =>
      expect(menuOn(userID)).toBeNull(),
    );
    expect(mockSwitch).toBeUndefined();
  });

  it('is gone once the session has ended', () => {
    mockOnyx = {[SHARED_KEY]: myDoc({ongoing: false})};
    renderScreen();
    expect(menuOn(FRIEND)).toBeNull();
    expect(mockSwitch).toBeUndefined();
  });

  it('hands the session on after a question', () => {
    renderScreen();
    choose(FRIEND, 'sharedSessionAdmin.makeHost');
    expect(SharedSessionOps.transferSessionAdmin).not.toHaveBeenCalled();
    const question =
      mockConfirms['sharedSessionAdmin.makeHostTitle:{"displayName":"Filip"}'];
    expect(question.isVisible).toBe(true);
    act(() => question.onConfirm());
    expect(SharedSessionOps.transferSessionAdmin).toHaveBeenCalledWith(
      SESSION_ID,
      FRIEND,
    );
  });

  it('removes someone after a question', () => {
    renderScreen();
    choose(STRANGER, 'sharedSessionAdmin.remove');
    expect(SharedSessionOps.removeSessionMember).not.toHaveBeenCalled();
    act(() =>
      mockConfirms[
        'sharedSessionAdmin.removeTitle:{"displayName":"Stanislav"}'
      ].onConfirm(),
    );
    expect(SharedSessionOps.removeSessionMember).toHaveBeenCalledWith(
      SESSION_ID,
      STRANGER,
    );
  });

  it('only takes back the invite of someone who has not answered', () => {
    renderScreen();
    fireEvent.press(screen.getByTestId(`session-member-menu-${INVITED}`));
    expect(mockMenu?.menuItems.map(({text}) => text)).toEqual([
      'sharedSessionAdmin.takeBackInvite',
    ]);
    act(() => mockMenu?.menuItems[0].onSelected());
    expect(SharedSessionOps.removeSessionMember).toHaveBeenCalledWith(
      SESSION_ID,
      INVITED,
    );
  });

  it('closes when the session goes to another host, and stays closed', () => {
    const question = () =>
      mockConfirms['sharedSessionAdmin.removeTitle:{"displayName":"Filip"}'];
    const {rerender} = renderScreen();
    const becomes = (document: SharedSession) => {
      mockOnyx = {[SHARED_KEY]: document};
      rerender(membersScreen());
    };

    fireEvent.press(screen.getByTestId(`session-member-menu-${FRIEND}`));
    expect(mockMenu?.isVisible).toBe(true);
    becomes(doc());
    expect(mockMenu?.isVisible).toBe(false);
    becomes(myDoc());
    expect(mockMenu?.isVisible).toBe(false);

    choose(FRIEND, 'sharedSessionAdmin.remove');
    expect(question().isVisible).toBe(true);
    becomes(doc());
    expect(question().isVisible).toBe(false);
    becomes(myDoc());
    expect(question().isVisible).toBe(false);
    expect(SharedSessionOps.removeSessionMember).not.toHaveBeenCalled();
  });

  it('closes when the person leaves meanwhile', () => {
    const {rerender} = renderScreen();
    fireEvent.press(screen.getByTestId(`session-member-menu-${FRIEND}`));
    const without = myDoc();
    without.members[FRIEND] = {
      ...without.members[FRIEND],
      status: CONST.SESSION.MEMBER_STATUS.LEFT,
    };
    mockOnyx = {[SHARED_KEY]: without};
    rerender(membersScreen());
    expect(mockMenu?.isVisible).toBe(false);
  });

  it('waits for the server on someone just removed', () => {
    const removing = myDoc();
    removing.members[FRIEND] = {
      ...removing.members[FRIEND],
      pending_removal: true,
    };
    mockOnyx = {[SHARED_KEY]: removing};
    renderScreen();
    expect(menuOn(FRIEND)).toBeNull();
    expect(
      screen.getByTestId(`session-member-role-${FRIEND}`),
    ).toHaveTextContent('sharedSessionAdmin.removing');
  });

  it('says who may invite, which is everyone until they turn it off', () => {
    const {unmount} = renderScreen();
    expect(mockSwitch?.isOn).toBe(true);
    act(() => mockSwitch?.onToggle(false));
    expect(SharedSessionOps.setMembersCanInvite).toHaveBeenCalledWith(
      SESSION_ID,
      false,
    );
    unmount();

    mockOnyx = {[SHARED_KEY]: myDoc({members_can_invite: false})};
    renderScreen();
    expect(mockSwitch?.isOn).toBe(false);
    expect(screen.getByTestId('session-members-invite')).toBeTruthy();
  });
});

describe('someone who is no longer in the session', () => {
  it('is told so, and nothing is read for them', () => {
    mockOnyx = {};
    mockStored = {
      [SESSION_ID]: {
        shared: true,
        member_status: CONST.SHARED_SESSION.MEMBER_STATUS.REMOVED,
      },
    };
    renderScreen();
    expect(screen.getByTestId('session-members-former')).toHaveTextContent(
      'sharedSessionAdmin.notInSession',
    );
    expect(screen.queryByTestId('session-members-loading')).toBeNull();
    expect(useOpenSharedSession).toHaveBeenCalledWith(SESSION_ID, false);
  });
});
