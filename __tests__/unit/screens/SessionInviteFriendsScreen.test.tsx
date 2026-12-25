/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Inviting friends while in another live shared session (Sessions v2 W6b,
 * contract 1.3). The first invite shares a session that is still solo, which
 * takes the user out of the other one: the picker says so over its button, and
 * the send names it.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import HttpsError from '@libs/Errors/HttpsError';
import SessionInviteFriendsScreen from '@screens/SharedSession/SessionInviteFriendsScreen';
import {shareWithFriends} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {buildGroupListItem} from '../../utils/groupFixtures';
import {buildPlus} from '../../utils/plusFixtures';
import type {PlusFixtures} from '../../utils/plusFixtures';

const SESSION_ID = '-Nsolo';
const SAM = 'sam';
const KIM = 'kim';
const GROUP = 'group-1';

let mockOnyx: Record<string, unknown> = {};
let mockStored: Record<string, Partial<DrinkingSession>> | undefined;
let mockCurrent: {sessionId: string; notice: string | undefined} | undefined;
let mockProfiles: Record<UserID, {display_name: string; photo_url: string}> =
  {};
let mockAreGroupsEnabled = false;
let mockGroups: unknown[] = [];
let mockPlus = buildPlus();

jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockPlus,
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock(
  '@components/PlusLimitSheet',
  () =>
    jest.requireActual<PlusFixtures>('../../utils/plusFixtures').limitSheetMock,
);

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({
    friends: Object.fromEntries(
      Object.keys(mockProfiles).map(userID => [userID, true]),
    ),
  }),
}));
jest.mock('@hooks/useFriendsData', () => ({
  __esModule: true,
  default: () => ({
    profileList: mockProfiles,
    userStatusList: {},
    isLoading: false,
  }),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useGroupList', () => ({
  __esModule: true,
  default: () => ({groups: mockGroups, invites: [], isLoaded: true}),
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: ({
    namedSessionId,
    isNeeded,
  }: {
    namedSessionId?: string;
    isNeeded?: boolean;
  }) => {
    if (!isNeeded) {
      return undefined;
    }
    return namedSessionId
      ? {sessionId: namedSessionId, notice: `leave ${namedSessionId}`}
      : mockCurrent;
  },
}));
jest.mock('@userActions/SharedSession', () => ({
  openSharedSession: jest.fn(),
  getCurrentSharedSessionId: (error: {currentSessionId?: string}) =>
    error.currentSessionId,
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  shareWithFriends: jest.fn(),
  getJoinErrorKind: (error: {kind?: string}) => error.kind ?? 'unknown',
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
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
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));

type ChildrenProps = {children?: React.ReactNode};
// Declared as functions: the mocks run before any `const` here is set.
function mockPassThrough() {
  return {
    __esModule: true,
    default: ({children}: ChildrenProps) => children,
  };
}
function mockNothing() {
  return {__esModule: true, default: () => null};
}
jest.mock('@components/ScreenWrapper', () => mockPassThrough());
jest.mock('@components/FixedFooter', () => mockPassThrough());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Groups/GroupTile', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/ProfileImage', () => mockNothing());
jest.mock('@components/SelectCircle', () => mockNothing());
jest.mock('@components/Social/NoFriendInfo', () => mockNothing());
jest.mock('@components/Social/SearchWindow', () => mockNothing());
jest.mock('@components/Social/UserOverviewSkeleton', () => mockNothing());
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockNothing());
jest.mock('@components/ScrollView', () => mockPassThrough());
jest.mock('@components/Icon/KirokuIcons', () => ({}));
type PressProps = ChildrenProps & {
  onPress?: () => void;
  testID?: string;
  text?: string;
  disabled?: boolean;
  isDisabled?: boolean;
};
function mockPressable({
  onPress,
  testID,
  text,
  children,
  disabled,
  isDisabled,
}: PressProps) {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return (
    <Text
      testID={testID}
      onPress={disabled || isDisabled ? undefined : onPress}>
      {text ?? children}
    </Text>
  );
}
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: (props: PressProps) => mockPressable(props),
}));
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: (props: PressProps) => mockPressable(props),
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: (props: PressProps) => mockPressable(props),
}));

const mockShare = jest.mocked(shareWithFriends);
const LEAVE = 'session-invite-friends-leave';

function renderScreen() {
  const Screen = SessionInviteFriendsScreen as unknown as React.ComponentType<{
    route: {params: {sessionId: string}};
    navigation: unknown;
  }>;
  render(<Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />);
}

const pickSam = () =>
  fireEvent.press(screen.getByTestId(`session-invite-friend-${SAM}`));

const send = () =>
  act(async () => {
    fireEvent.press(screen.getByTestId('session-invite-friends-send'));
    await Promise.resolve();
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockOnyx = {[ONYXKEYS.ONGOING_SESSION_DATA]: {id: SESSION_ID}};
  mockStored = undefined;
  mockCurrent = undefined;
  mockProfiles = {[SAM]: {display_name: 'Sam', photo_url: ''}};
  mockAreGroupsEnabled = false;
  mockGroups = [];
  mockPlus = buildPlus();
  mockShare.mockResolvedValue({[SAM]: 'invited'});
});

describe('SessionInviteFriendsScreen', () => {
  it('sends as ever when there is no other session', async () => {
    renderScreen();
    expect(screen.queryByTestId(LEAVE)).toBeNull();
    pickSam();
    await send();
    expect(mockShare).toHaveBeenCalledWith(SESSION_ID, [SAM], undefined);
  });

  it('says which session the invite leaves, and names it', async () => {
    mockCurrent = {sessionId: 'other', notice: "You'll leave Kim's session."};
    renderScreen();
    expect(screen.getByTestId(LEAVE).props.children).toBe(
      "You'll leave Kim's session.",
    );
    pickSam();
    await send();
    expect(mockShare).toHaveBeenCalledWith(SESSION_ID, [SAM], 'other');
  });

  it('says nothing for a session that is shared already', () => {
    mockCurrent = {sessionId: 'other', notice: "You'll leave Kim's session."};
    mockStored = {[SESSION_ID]: {shared: true, ongoing: true}};
    renderScreen();
    expect(screen.queryByTestId(LEAVE)).toBeNull();
  });

  it('asks when only the server knew, with the same friends still picked', async () => {
    mockShare.mockRejectedValueOnce({
      kind: 'leave_current_required',
      currentSessionId: 'elsewhere',
    });
    renderScreen();
    pickSam();
    await send();
    expect(screen.getByTestId(LEAVE).props.children).toBe('leave elsewhere');
    expect(screen.queryByTestId('session-invite-friends-message')).toBeNull();

    await send();
    expect(mockShare).toHaveBeenLastCalledWith(SESSION_ID, [SAM], 'elsewhere');
  });

  it('says when the drinks of the other one are still on their way', async () => {
    mockCurrent = {sessionId: 'other', notice: "You'll leave Kim's session."};
    mockShare.mockRejectedValueOnce({kind: 'still_saving'});
    renderScreen();
    pickSam();
    await send();
    expect(
      screen.getByTestId('session-invite-friends-message').props.children,
    ).toBe('sharedSessionJoin.error.stillSaving');
  });

  describe('when the server says it takes Kiroku Plus', () => {
    beforeEach(() =>
      mockShare.mockRejectedValueOnce(
        new HttpsError({
          message: 'conflict',
          status: CONST.HTTP_STATUS.CONFLICT.toString(),
          data: {
            reason: 'plus_limit',
            feature: 'SHARED_SESSION_PEOPLE',
            limit: 5,
          },
        }),
      ),
    );

    it('opens the sheet, with the same friends still picked', async () => {
      mockPlus = buildPlus({
        override: {features: {SHARED_SESSION_PEOPLE: {treatment: 'friction'}}},
      });
      renderScreen();
      pickSam();
      await send();
      expect(screen.getByTestId('limit-sheet')).toHaveTextContent(
        'SHARED_SESSION_PEOPLE 5',
      );
      expect(screen.queryByTestId('session-invite-friends-message')).toBeNull();

      await send();
      expect(mockShare).toHaveBeenLastCalledWith(SESSION_ID, [SAM], undefined);
    });

    it('says what it always said while shared sessions are free', async () => {
      renderScreen();
      pickSam();
      await send();
      expect(screen.queryByTestId('limit-sheet')).toBeNull();
      expect(screen.getByTestId('session-invite-friends-message')).toBeTruthy();
    });
  });
});

describe('the groups over the friend list', () => {
  const CHIP = `group-chip-${GROUP}`;
  const pickGroup = () => fireEvent.press(screen.getByTestId(CHIP));
  const invite = (friendCount: number) =>
    screen.getByText(
      `sharedSessionInvites.picker.send:${JSON.stringify({friendCount})}`,
    );

  beforeEach(() => {
    mockAreGroupsEnabled = true;
    mockProfiles = {
      [SAM]: {display_name: 'Sam', photo_url: ''},
      [KIM]: {display_name: 'Kim', photo_url: ''},
      otto: {display_name: 'Otto', photo_url: ''},
    };
    mockGroups = [
      {
        ...buildGroupListItem({friend_ids: {[SAM]: true, [KIM]: true}}),
        groupID: GROUP,
      },
    ];
  });

  it('are not there with groups or shared sessions off', () => {
    mockAreGroupsEnabled = false;
    renderScreen();
    expect(screen.queryByTestId(CHIP)).toBeNull();
    expect(screen.getByTestId(`session-invite-friend-${SAM}`)).toBeTruthy();
  });

  it('are not there for somebody without one', () => {
    mockGroups = [];
    renderScreen();
    expect(screen.queryByTestId(CHIP)).toBeNull();
  });

  it('pick everybody in one, and take them back at a second tap', async () => {
    renderScreen();
    fireEvent.press(screen.getByTestId('session-invite-friend-otto'));
    pickGroup();
    expect(invite(3)).toBeTruthy();
    pickGroup();
    expect(invite(1)).toBeTruthy();
    pickGroup();
    await send();
    expect(mockShare).toHaveBeenCalledWith(
      SESSION_ID,
      ['otto', SAM, KIM],
      undefined,
    );
  });

  it('leave out whoever is in the session or invited already', async () => {
    mockOnyx[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}`] = {
      admin_uid: 'me',
      members: {me: {status: 'active'}, [KIM]: {status: 'invited'}},
    };
    renderScreen();
    pickGroup();
    await send();
    expect(mockShare).toHaveBeenCalledWith(SESSION_ID, [SAM], undefined);
  });
});
