/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and fixture keys are dictated from outside */

/**
 * The people of joined sessions (docs/joined-sessions.md, 4.1, 4.3, 4.4 and
 * 8.3): the live header's button, inviting by code and from the friend list,
 * who is there, leaving, and the rows on the page of a session that is over.
 * Only the network, Onyx and the way out stand in. The words are the real ones.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {Share} from 'react-native';
import LivePeopleButton from '@components/DrinkingSessionWindow/LivePeopleButton';
import SessionCompanions from '@components/JoinedSession/SessionCompanions';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import {translate as mockTranslate} from '@libs/Localize';
import Navigation from '@libs/Navigation/Navigation';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import JoinedInviteFriendsScreen from '@screens/JoinedSession/JoinedInviteFriendsScreen';
import JoinedInviteScreen from '@screens/JoinedSession/JoinedInviteScreen';
import JoinedPeopleScreen from '@screens/JoinedSession/JoinedPeopleScreen';
import * as JoinedSessionActions from '@userActions/JoinedSession';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, JoinedSession} from '@src/types/onyx';

const ME = 'me';
const KUBA = 'kuba';
const JANA = 'jana';
const TERKA = 'terka';
const MINE = '-Nmine';
const LINK = '-Nlink1';
const NOW = Date.UTC(2026, 11, 26, 21, 0, 0);
const HOUR = 60 * 60 * 1000;

let mockLocale: 'en' | 'cs_cz' = 'en';
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (...args: [never]) => mockTranslate(mockLocale, ...args),
    preferredLocale: mockLocale,
  }),
}));
let mockOnyx: Record<string, unknown> = {};
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key], {status: 'loaded'}],
  };
});
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({icon: '#000000'}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 375, windowHeight: 812}),
}));
let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
let mockAreJoinedOn = true;
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreJoinedOn,
}));
jest.mock('@hooks/useIsStillInFront', () => ({
  __esModule: true,
  default: () => () => true,
}));
jest.mock('@hooks/useOpenJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useGroupList', () => ({
  __esModule: true,
  default: () => ({groups: [], invites: [], isLoaded: true}),
}));
let mockStored: Record<string, DrinkingSession> = {};
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: {kuba: true, terka: true}}),
}));
const mockProfiles: Record<string, {display_name: string; photo_url: string}> =
  {
    kuba: {display_name: 'Kuba', photo_url: ''},
    jana: {display_name: 'Jana', photo_url: ''},
    terka: {display_name: 'Terka', photo_url: ''},
    me: {display_name: 'Me', photo_url: ''},
  };
jest.mock('@hooks/useFriendsData', () => ({
  __esModule: true,
  default: () => ({
    profileList: mockProfiles,
    userStatusList: {},
    isLoading: false,
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@libs/StringUtilsKiroku', () => ({
  __esModule: true,
  copyToClipboard: jest.fn(),
}));
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  cancelJoinedInvite: jest.fn(),
  getJoinedSessionCode: jest.fn(),
  inviteToJoinedSession: jest.fn(),
  leaveJoinedSession: jest.fn(),
  openJoinedSession: jest.fn(),
  resetJoinedSessionCode: jest.fn(),
}));

type WithChildren = {children?: React.ReactNode; testID?: string};
type NativeStandIns = {
  View: React.ComponentType<WithChildren>;
  Text: React.ComponentType<WithChildren>;
  TouchableOpacity: React.ComponentType<
    WithChildren & {
      onPress?: () => void;
      disabled?: boolean;
      accessibilityRole?: string;
      accessibilityLabel?: string;
    }
  >;
};
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@components/ScreenWrapper', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({children, testID}: WithChildren) => (
      <View testID={testID}>{children}</View>
    ),
  };
});
jest.mock('@components/HeaderWithBackButton', () => {
  const {Text} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({title}: {title: string}) => (
      <Text testID="screen-title">{title}</Text>
    ),
  };
});
jest.mock('@components/Section', () => {
  const {Text, View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({title, children}: WithChildren & {title: string}) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
  };
});
jest.mock('@components/ConfirmModal', () => {
  const {Text, TouchableOpacity, View} =
    jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      isConfirmLoading,
      prompt,
      onConfirm,
      onCancel,
    }: {
      isVisible: boolean;
      isConfirmLoading?: boolean;
      prompt: string;
      onConfirm: () => void;
      onCancel: () => void;
    }) =>
      isVisible ? (
        <View testID="question">
          <Text>{prompt}</Text>
          {isConfirmLoading ? <View testID="question-busy" /> : null}
          <TouchableOpacity
            accessibilityRole="button"
            onPress={onConfirm}
            testID="question-yes"
          />
          <TouchableOpacity
            accessibilityRole="button"
            onPress={onCancel}
            testID="question-no"
          />
        </View>
      ) : null,
  };
});
jest.mock('@components/PopoverMenu', () => {
  const {Text, TouchableOpacity, View} =
    jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      menuItems,
      onItemSelected,
    }: {
      isVisible: boolean;
      menuItems: Array<{
        text: string;
        description: string;
        onSelected: () => void;
      }>;
      onItemSelected: () => void;
    }) =>
      isVisible ? (
        <View testID="kind-sheet">
          {menuItems.map(({text, description, onSelected}) => (
            <TouchableOpacity
              accessibilityRole="button"
              key={text}
              onPress={() => {
                onItemSelected();
                onSelected();
              }}>
              <Text>{text}</Text>
              <Text>{description}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null,
  };
});
jest.mock('@components/MenuItem', () => {
  const {Text, TouchableOpacity} =
    jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      onPress,
      disabled,
      testID,
    }: {
      title: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        disabled={disabled}
        testID={testID}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@components/QRCodePanel', () => {
  const {Text} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({value, testID}: {value: string; testID: string}) => (
      <Text testID={testID}>{value}</Text>
    ),
  };
});
jest.mock('@components/Social/SearchWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/NoFriendInfo', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Search/SendFriendRequestButton', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({userTo}: {userTo: string}) => (
      <View testID={`add-friend-${userTo}`} />
    ),
  };
});
jest.mock('@components/SharedSession/SessionMemberAvatar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Tooltip', () => ({
  __esModule: true,
  default: ({children}: WithChildren) => children,
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => {
  const {Text, TouchableOpacity} =
    jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      isDisabled,
      isLoading,
      testID,
    }: {
      text: string;
      onPress: () => void;
      isDisabled?: boolean;
      isLoading?: boolean;
      testID?: string;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        disabled={isDisabled === true || isLoading === true}
        testID={testID}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: ({
      children,
      onPress,
      disabled,
      accessibilityLabel,
      testID,
    }: WithChildren & {
      onPress: () => void;
      disabled?: boolean;
      accessibilityLabel?: string;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        disabled={disabled}
        testID={testID}>
        {children}
      </TouchableOpacity>
    ),
  };
});

const mockGetCode = jest.mocked(JoinedSessionActions.getJoinedSessionCode);
const mockResetCode = jest.mocked(JoinedSessionActions.resetJoinedSessionCode);
const mockInvite = jest.mocked(JoinedSessionActions.inviteToJoinedSession);
const mockTakeBack = jest.mocked(JoinedSessionActions.cancelJoinedInvite);
const mockLeave = jest.mocked(JoinedSessionActions.leaveJoinedSession);

function session(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: MINE,
    schema_version: 2,
    start_time: NOW - 2 * HOUR,
    ongoing: true,
    timezone: 'Europe/Prague',
    type: 'live',
    entries: {},
    ...overrides,
  };
}

/** The user's session, live or not, and in the link when one is given. */
function have(own: DrinkingSession): void {
  mockStored = {[MINE]: own};
  if (own.ongoing) {
    mockOnyx[ONYXKEYS.ONGOING_SESSION_DATA] = own;
  }
}

type Members = JoinedSession['members'];

function active(joinedAt: number, endedAt?: number): Members[string] {
  return {
    status: 'active',
    session_id: `s-${joinedAt}`,
    joined_at: joinedAt,
    ...(endedAt === undefined ? {} : {ended_at: endedAt}),
  };
}

function invited(by: string, at = 1): Members[string] {
  return {status: 'invited', invited_by: by, invited_at: at};
}

function link(members: Members): void {
  mockOnyx[`${ONYXKEYS.COLLECTION.JOINED_SESSION}${LINK}`] = {
    id: LINK,
    created_at: 1,
    join_code: 'P5KEXN',
    members,
    member_profiles: mockProfiles,
  };
}

type ScreenOf = React.ComponentType<{
  route: {params: {sessionId: string}};
}>;

async function open(Screen: unknown) {
  const Component = Screen as ScreenOf;
  render(<Component route={{params: {sessionId: MINE}}} />);
  await act(async () => {});
}

async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
}

const textOf = (testID: string): string =>
  [(screen.getByTestId(testID).props as {children: string | string[]}).children]
    .flat()
    .join('');

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = 'en';
  mockOnyx = {};
  mockStored = {};
  mockIsOffline = false;
  mockAreJoinedOn = true;
  mockGetCode.mockResolvedValue({kind: 'ok', joinedID: LINK, code: 'P5KEXN'});
  mockResetCode.mockResolvedValue({kind: 'ok', joinedID: LINK, code: 'NEW123'});
  mockTakeBack.mockResolvedValue({kind: 'ok'});
  mockLeave.mockResolvedValue({kind: 'ok'});
});

describe("the live header's button", () => {
  const renderButton = (own: DrinkingSession, canInvite: boolean) =>
    render(
      <LivePeopleButton
        sessionId={MINE}
        session={own}
        sharedSession={undefined}
        canInvite={canInvite}
      />,
    );

  it('opens inviting while the user is alone', () => {
    renderButton(session(), false);
    fireEvent.press(screen.getByTestId('session-invite-button'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(MINE),
    );
    expect(screen.queryByTestId('kind-sheet')).toBeNull();
  });

  it('asks which kind while both are on', () => {
    renderButton(session(), true);
    fireEvent.press(screen.getByTestId('session-invite-button'));
    expect(Navigation.navigate).not.toHaveBeenCalled();
    fireEvent.press(
      screen.getByText(mockTranslate('en', 'joinedSession.kind.joined')),
    );
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(MINE),
    );
    expect(screen.queryByTestId('kind-sheet')).toBeNull();

    fireEvent.press(screen.getByTestId('session-invite-button'));
    fireEvent.press(
      screen.getByText(mockTranslate('en', 'joinedSession.kind.shared')),
    );
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.DRINKING_SESSION_INVITE.getRoute(MINE),
    );
  });

  it('shows who is there and opens the list of them', () => {
    link({[ME]: active(1), [KUBA]: active(2), [JANA]: active(3, NOW)});
    renderButton(session({joined_id: LINK}), true);
    expect(textOf('session-members-count')).toBe('3');
    expect(screen.getByTestId(`session-member-face-${KUBA}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-members-button'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_PEOPLE.getRoute(MINE),
    );
  });

  it('is the shared kind with joined sessions off, or none at all', () => {
    mockAreJoinedOn = false;
    const {rerender} = renderButton(session(), true);
    fireEvent.press(screen.getByTestId('session-invite-button'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_INVITE.getRoute(MINE),
    );
    rerender(
      <LivePeopleButton
        sessionId={MINE}
        session={session()}
        canInvite={false}
      />,
    );
    expect(screen.queryByTestId('session-invite-button')).toBeNull();
  });
});

describe('inviting by code', () => {
  it('shows the code of the link and sends it on', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({action: 'sharedAction'});
    have(session());
    await open(JoinedInviteScreen);
    expect(mockGetCode).toHaveBeenCalledWith(MINE);
    expect(textOf('session-invite-code')).toBe('P5K EXN');
    expect(textOf('session-invite-qr')).toMatch(/\/s\/P5KEXN$/);
    await press('session-invite-share');
    expect(share).toHaveBeenCalledWith({
      message: expect.stringMatching(/\/s\/P5KEXN/) as string,
    });
    share.mockRestore();
  });

  it('copies the link where there is nothing to share with', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockRejectedValue(new Error('not supported'));
    have(session());
    await open(JoinedInviteScreen);
    await press('session-invite-share');
    expect(copyToClipboard).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Link copied')).toBeTruthy();
    share.mockRestore();
  });

  it('gives a new code to anybody, after a question', async () => {
    have(session({joined_id: LINK}));
    await open(JoinedInviteScreen);
    await press('session-invite-reset');
    expect(mockResetCode).not.toHaveBeenCalled();
    await press('question-yes');
    expect(mockResetCode).toHaveBeenCalledWith(MINE);
    expect(textOf('session-invite-code')).toBe('NEW 123');
  });

  it("says so when there's no connection, and when the evening is over", async () => {
    mockIsOffline = true;
    have(session());
    await open(JoinedInviteScreen);
    expect(screen.getByTestId('session-invite-offline')).toBeTruthy();
    expect(mockGetCode).not.toHaveBeenCalled();
    screen.unmount();

    mockIsOffline = false;
    mockGetCode.mockResolvedValue({kind: 'session_ended'});
    have(session({ongoing: false}));
    mockOnyx = {};
    await open(JoinedInviteScreen);
    expect(textOf('session-invite-error')).toBe(
      mockTranslate('en', 'joinedSession.invite.ended'),
    );
    expect(screen.queryByTestId('session-invite-retry')).toBeNull();
  });

  it('tries again after a failure', async () => {
    have(session());
    mockGetCode.mockResolvedValueOnce({kind: 'unknown'});
    await open(JoinedInviteScreen);
    await press('session-invite-retry');
    expect(textOf('session-invite-code')).toBe('P5K EXN');
  });

  it('lists who was asked, and takes back only the own invites', async () => {
    have(session({joined_id: LINK}));
    link({
      [ME]: active(1),
      [KUBA]: active(2),
      [JANA]: invited(KUBA, 3),
      [TERKA]: invited(ME, 4),
    });
    await open(JoinedInviteScreen);
    expect(screen.getByTestId(`session-member-${JANA}`)).toBeTruthy();
    expect(screen.queryByTestId(`joined-take-back-${JANA}`)).toBeNull();
    await press(`joined-take-back-${TERKA}`);
    expect(mockTakeBack).toHaveBeenCalledWith(LINK, TERKA);
    expect(screen.queryByTestId('joined-take-back-error')).toBeNull();

    mockTakeBack.mockResolvedValue({kind: 'unknown'});
    await press(`joined-take-back-${TERKA}`);
    expect(screen.getByTestId('joined-take-back-error')).toBeTruthy();
  });

  it("isn't there with joined sessions off", async () => {
    mockAreJoinedOn = false;
    have(session());
    await open(JoinedInviteScreen);
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(mockGetCode).not.toHaveBeenCalled();
  });
});

describe('inviting friends', () => {
  it('sends the picked ones and shows what came of it', async () => {
    have(session({joined_id: LINK}));
    link({[ME]: active(1), [KUBA]: active(2)});
    mockInvite.mockResolvedValue({
      kind: 'ok',
      joinedID: LINK,
      invites: {[TERKA]: 'invited'},
    });
    await open(JoinedInviteFriendsScreen);
    expect(textOf('screen-title')).toBe(
      mockTranslate('en', 'sharedSessionInvites.picker.title'),
    );
    expect(textOf(`session-invite-friend-status-${KUBA}`)).toBe(
      mockTranslate('en', 'joinedSession.invite.withYou'),
    );
    await press(`session-invite-friend-${TERKA}`);
    await press('session-invite-friends-send');
    expect(mockInvite).toHaveBeenCalledWith(MINE, [TERKA]);
    expect(screen.getByTestId('session-invite-friends-message')).toBeTruthy();
    // The one button leaves now.
    await press('session-invite-friends-send');
    expect(Navigation.goBack).toHaveBeenCalled();
  });

  it('says why nothing was sent', async () => {
    have(session());
    mockInvite.mockResolvedValue({kind: 'own_session_shared'});
    await open(JoinedInviteFriendsScreen);
    await press(`session-invite-friend-${KUBA}`);
    await press('session-invite-friends-send');
    expect(textOf('session-invite-friends-message')).toBe(
      "You're in a shared session. Leave it first, then try again.",
    );
  });

  it('asks who was there once the evening is over', async () => {
    have(session({ongoing: false}));
    await open(JoinedInviteFriendsScreen);
    expect(textOf('screen-title')).toBe(
      mockTranslate('en', 'joinedSession.invite.afterwardsTitle'),
    );
    expect(screen.getByTestId('joined-invite-afterwards')).toBeTruthy();
  });
});

describe('the list of people', () => {
  it('says who is out, who has ended and who was asked', async () => {
    have(session({joined_id: LINK}));
    link({
      [ME]: active(1),
      [KUBA]: active(2),
      [JANA]: active(3, Date.UTC(2026, 11, 26, 20, 10)),
      [TERKA]: invited(ME),
    });
    await open(JoinedPeopleScreen);
    expect(useOpenJoinedSession).toHaveBeenCalledWith(
      LINK,
      expect.any(Function),
    );
    expect(screen.getByText('Joined (3)')).toBeTruthy();
    expect(screen.getByText('You · Still out')).toBeTruthy();
    expect(textOf(`joined-member-out-${KUBA}`)).toBe('Still out');
    expect(textOf(`joined-member-ended-${JANA}`)).toMatch(/^Ended at /);
    expect(screen.getByTestId(`joined-take-back-${TERKA}`)).toBeTruthy();
    // Only somebody who isn't a friend can be added.
    expect(screen.getByTestId(`add-friend-${JANA}`)).toBeTruthy();
    expect(screen.queryByTestId(`add-friend-${KUBA}`)).toBeNull();
    expect(screen.queryByTestId(`add-friend-${ME}`)).toBeNull();
  });

  it('leaves after one question', async () => {
    have(session({joined_id: LINK}));
    link({[ME]: active(1), [KUBA]: active(2)});
    await open(JoinedPeopleScreen);
    await press('joined-leave');
    await press('question-no');
    expect(mockLeave).not.toHaveBeenCalled();
    await press('joined-leave');
    await press('question-yes');
    expect(mockLeave).toHaveBeenCalledWith(MINE);
    expect(Navigation.goBack).toHaveBeenCalled();
  });

  it('is busy until the server has answered', async () => {
    let answer: (result: {kind: 'ok'}) => void = () => {};
    mockLeave.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    have(session({joined_id: LINK}));
    link({[ME]: active(1), [KUBA]: active(2)});
    await open(JoinedPeopleScreen);
    await press('joined-leave');
    expect(screen.queryByTestId('question-busy')).toBeNull();
    await press('question-yes');
    expect(screen.getByTestId('question-busy')).toBeTruthy();
    expect(Navigation.goBack).not.toHaveBeenCalled();
    await act(async () => answer({kind: 'ok'}));
    expect(screen.queryByTestId('question')).toBeNull();
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('says so when they could not be read, and tries again', async () => {
    have(session({joined_id: LINK}));
    await open(JoinedPeopleScreen);
    expect(screen.getByTestId('joined-people-empty')).toBeTruthy();
    const onRead = jest.mocked(useOpenJoinedSession).mock.lastCall?.[1];
    act(() => onRead?.('unknown'));
    expect(screen.getByText("Couldn't load the sessions.")).toBeTruthy();

    jest
      .mocked(JoinedSessionActions.openJoinedSession)
      .mockResolvedValueOnce({kind: 'not_found'});
    await press('joined-page-retry');
    expect(JoinedSessionActions.openJoinedSession).toHaveBeenCalledWith(LINK);
    expect(screen.getByTestId('joined-page-gone')).toBeTruthy();
  });

  it('says when somebody ended in Czech without a preposition', async () => {
    mockLocale = 'cs_cz';
    have(session({joined_id: LINK}));
    link({[ME]: active(1), [KUBA]: active(2, NOW)});
    await open(JoinedPeopleScreen);
    expect(textOf(`joined-member-ended-${KUBA}`)).toMatch(/^Konec: \d/);
  });

  it('offers nothing to leave while nobody else has joined', async () => {
    have(session({joined_id: LINK}));
    link({[ME]: active(1), [KUBA]: invited(ME)});
    await open(JoinedPeopleScreen);
    expect(screen.queryByTestId('joined-leave')).toBeNull();
    expect(screen.queryByTestId('joined-people-everybody')).toBeNull();
  });

  it("opens everybody's entries and inviting, live and afterwards", async () => {
    have(session({joined_id: LINK}));
    link({[ME]: active(1), [KUBA]: active(2)});
    await open(JoinedPeopleScreen);
    await press('joined-people-everybody');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.JOINED_SESSION.getRoute(LINK),
    );
    await press('session-members-invite');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(MINE),
    );
    screen.unmount();

    mockOnyx[ONYXKEYS.ONGOING_SESSION_DATA] = undefined;
    have(session({joined_id: LINK, ongoing: false}));
    await open(JoinedPeopleScreen);
    await press('session-members-invite');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE_FRIENDS.getRoute(MINE),
    );
  });

  it('says so offline before it was ever loaded', async () => {
    mockIsOffline = true;
    have(session({joined_id: LINK}));
    await open(JoinedPeopleScreen);
    expect(
      screen.getByText(
        mockTranslate('en', 'sharedSessionLive.membersScreen.offline'),
      ),
    ).toBeTruthy();
  });
});

describe('the page of a session that is over', () => {
  const ended = (overrides: Partial<DrinkingSession> = {}) =>
    session({ongoing: false, end_time: NOW, ...overrides});
  const show = (own: DrinkingSession) =>
    render(<SessionCompanions sessionId={MINE} session={own} />);

  it('offers to add who was there', () => {
    show(ended());
    expect(screen.queryByTestId('session-companions')).toBeNull();
    fireEvent.press(screen.getByTestId('session-add-companions'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE_FRIENDS.getRoute(MINE),
    );
  });

  it('names who the user was with and opens their entries', () => {
    link({[ME]: active(1), [KUBA]: active(2), [JANA]: active(3)});
    show(ended({joined_id: LINK}));
    expect(screen.getByText('With Kuba and Jana')).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-companions'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.JOINED_SESSION.getRoute(LINK),
    );
  });

  it('promises nobody when the user is alone in the link', () => {
    link({[ME]: active(1)});
    show(ended({joined_id: LINK}));
    expect(screen.queryByTestId('session-companions')).toBeNull();
  });

  it('shows nothing on a session that has no part in this', () => {
    for (const own of [
      session(),
      ended({shared: true}),
      ended({schema_version: undefined}),
    ]) {
      show(own);
      expect(screen.queryByTestId('session-add-companions')).toBeNull();
      screen.unmount();
    }
    mockAreJoinedOn = false;
    show(ended({joined_id: LINK}));
    expect(screen.queryByTestId('session-add-companions')).toBeNull();
  });
});
