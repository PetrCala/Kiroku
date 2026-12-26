/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The live session's invite screen (Sessions v2 W6a, RFC §7.1, §7.2).
 *
 * Opening it fetches the join code, which is what shares a solo session. It
 * shows the code as a QR code of the join link and in large type, sends the
 * link through the share sheet, lets only the admin reset the code, and says
 * plainly when it can't show one: offline, after the session ended, or when
 * the user may not invite.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {Share} from 'react-native';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import Navigation from '@libs/Navigation/Navigation';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import SessionInviteScreen from '@screens/SharedSession/SessionInviteScreen';
import * as SharedSession from '@userActions/SharedSession';
import {shareSession} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  SharedSession as SharedSessionDocument,
} from '@src/types/onyx';

const SESSION_ID = '-Nshared1';
const UID = 'uid-host';
const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}`;

let mockOnyx: Record<string, unknown> = {};
let mockIsOffline = false;
let mockIsEnabled = true;
let mockIsNearbyEnabled = false;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
let mockStored: Record<string, Partial<DrinkingSession>> | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: () => mockIsNearbyEnabled,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-host'}}}),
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
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({cardBG: '#ffffff', border: '#000000'}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 390, windowHeight: 844}),
}));
jest.mock('@libs/SessionName', () => ({
  getSessionDisplayName: (session: {name?: string}) => session.name ?? '',
}));
jest.mock('@libs/StringUtilsKiroku', () => ({copyToClipboard: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({
  resetSessionJoinCode: jest.fn(),
  getCurrentSharedSessionId: (error: {currentSessionId?: string}) =>
    error.currentSessionId,
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  shareSession: jest.fn(),
  getJoinErrorKind: (error: {kind?: string}) => error.kind ?? 'unknown',
}));
// The session the user is in now, which sharing this one takes them out of.
let mockCurrent: {sessionId: string; notice: string | undefined} | undefined;
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: jest.fn(
    ({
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
  ),
}));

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
jest.mock('@components/QRCodePanel', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{testID?: string; children?: string}>;
  };
  return {
    __esModule: true,
    default: ({value}: {value: string}) => (
      <Text testID="session-invite-qr">{value}</Text>
    ),
  };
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
jest.mock('@components/MenuItem', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({title, onPress}: {title: string; onPress: () => void}) => (
      <Text onPress={onPress}>{title}</Text>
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
// The confirmation shows its confirm button while open.
jest.mock('@components/ConfirmModal', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      isVisible,
      onConfirm,
    }: {
      isVisible: boolean;
      onConfirm: () => void;
    }) =>
      isVisible ? (
        <Text testID="reset-confirm" onPress={onConfirm}>
          confirm
        </Text>
      ) : null,
  };
});

const mockFetch = jest.mocked(shareSession);
const mockReset = jest.mocked(SharedSession.resetSessionJoinCode);

type AnyScreen = React.ComponentType<{
  route: {params: {sessionId: string}};
  navigation: unknown;
}>;

async function renderScreen() {
  const Screen = SessionInviteScreen as unknown as AnyScreen;
  render(<Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />);
  // Let the code request settle.
  await act(async () => {
    await Promise.resolve();
  });
}

function sharedDocument(
  overrides: Partial<SharedSessionDocument> = {},
): SharedSessionDocument {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: 0,
    end_time: 0,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: UID,
    members: {
      [UID]: {
        role: CONST.SESSION.MEMBER_ROLE.ADMIN,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
      'uid-guest': {
        role: CONST.SESSION.MEMBER_ROLE.MEMBER,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
    },
    join_code: 'ABC234',
    ...overrides,
  };
}

const isDisabled = (testID: string) =>
  (
    screen.getByTestId(testID).props.accessibilityState as {
      disabled: boolean;
    }
  ).disabled;

beforeEach(() => {
  jest.clearAllMocks();
  mockOnyx = {
    [ONYXKEYS.ONGOING_SESSION_DATA]: {id: SESSION_ID, name: 'Friday evening'},
  };
  mockIsOffline = false;
  mockIsEnabled = true;
  mockIsNearbyEnabled = false;
  mockStored = undefined;
  mockCurrent = undefined;
  mockFetch.mockResolvedValue('ABC234');
});

describe('SessionInviteScreen', () => {
  it('fetches the code on open and shows it as a QR code and in large type', async () => {
    await renderScreen();

    expect(mockFetch).toHaveBeenCalledWith(SESSION_ID, undefined);
    expect(screen.queryByTestId('session-invite-leave')).toBeNull();
    expect(screen.getByTestId('session-invite-qr').props.children).toBe(
      'https://app.kiroku.cz/s/ABC234',
    );
    // Split in two halves for reading out, and spelled for a screen reader.
    const code = screen.getByTestId('session-invite-code');
    expect(code.props.children).toBe('ABC 234');
    expect(code.props.accessibilityLabel).toBe('A B C 2 3 4');
    expect(screen.getByTestId('session-invite-name').props.children).toBe(
      'Friday evening',
    );
  });

  it('reads the whole session of one already shared, so the host can reset its code', async () => {
    await renderScreen();
    expect(useOpenSharedSession).toHaveBeenLastCalledWith(SESSION_ID, false);

    mockOnyx[ONYXKEYS.ONGOING_SESSION_DATA] = {
      id: SESSION_ID,
      name: 'Friday evening',
      shared: true,
    };
    await renderScreen();
    expect(useOpenSharedSession).toHaveBeenLastCalledWith(SESSION_ID, true);
  });

  it('follows the code in the shared document, which a reset elsewhere changes', async () => {
    mockOnyx[SHARED_KEY] = sharedDocument({join_code: 'XYZ789'});
    await renderScreen();
    expect(screen.getByTestId('session-invite-code').props.children).toBe(
      'XYZ 789',
    );
  });

  it('hides the code from a member once only the host may invite', async () => {
    const members = {
      [UID]: {
        role: CONST.SESSION.MEMBER_ROLE.MEMBER,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
      'uid-guest': {
        role: CONST.SESSION.MEMBER_ROLE.ADMIN,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
    };
    const someoneElses = {admin_uid: 'uid-guest', members, join_code: null};
    mockOnyx[SHARED_KEY] = sharedDocument(someoneElses);
    await renderScreen();
    expect(screen.getByTestId('session-invite-code')).toBeTruthy();
    screen.unmount();

    // The code this screen fetched while they still could is no use either.
    mockOnyx[SHARED_KEY] = sharedDocument({
      ...someoneElses,
      members_can_invite: false,
    });
    await renderScreen();
    expect(screen.queryByTestId('session-invite-code')).toBeNull();
    expect(screen.queryByTestId('session-invite-qr')).toBeNull();
    expect(isDisabled('session-invite-friends')).toBe(true);
  });

  it('has nothing left for someone the host removed while it was open', async () => {
    mockOnyx = {};
    mockStored = {
      [SESSION_ID]: {
        shared: true,
        ongoing: false,
        member_status: CONST.SHARED_SESSION.MEMBER_STATUS.REMOVED,
      },
    };
    await renderScreen();
    expect(screen.queryByTestId('session-invite-code')).toBeNull();
    expect(screen.getByText('sharedSessionAdmin.notInSession')).toBeTruthy();
    expect(isDisabled('session-invite-friends')).toBe(true);
    expect(useOpenSharedSession).toHaveBeenLastCalledWith(SESSION_ID, false);
  });

  it('sends the link through the share sheet', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({action: Share.sharedAction});
    await renderScreen();

    fireEvent.press(screen.getByTestId('session-invite-share'));
    expect(share).toHaveBeenCalledWith({
      message: `sharedSessionLive.inviteScreen.shareMessage:${JSON.stringify({link: 'https://app.kiroku.cz/s/ABC234'})}`,
    });
  });

  it('copies the link where there is no share sheet', async () => {
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('unsupported'));
    await renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('session-invite-share'));
      await Promise.resolve();
    });
    expect(copyToClipboard).toHaveBeenCalledWith(
      'https://app.kiroku.cz/s/ABC234',
    );
    expect(screen.getByTestId('session-invite-share').props.children).toBe(
      'sharedSessionLive.inviteScreen.linkCopied',
    );
  });

  it('copies nothing when the user closes a browser share sheet', async () => {
    jest
      .spyOn(Share, 'share')
      .mockRejectedValue(
        Object.assign(new Error('Share canceled'), {name: 'AbortError'}),
      );
    await renderScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('session-invite-share'));
      await Promise.resolve();
    });
    expect(copyToClipboard).not.toHaveBeenCalled();
    expect(screen.getByTestId('session-invite-share').props.children).toBe(
      'sharedSessionLive.inviteScreen.shareLink',
    );
  });

  it('opens the friend invite', async () => {
    await renderScreen();
    fireEvent.press(screen.getByTestId('session-invite-friends'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_INVITE_FRIENDS.getRoute(SESSION_ID),
    );
  });

  it('lets the admin reset the code, after a confirmation', async () => {
    mockOnyx[SHARED_KEY] = sharedDocument();
    mockReset.mockResolvedValue('NEW456');
    await renderScreen();

    expect(screen.queryByTestId('reset-confirm')).toBeNull();
    fireEvent.press(screen.getByTestId('session-invite-reset'));
    expect(mockReset).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('reset-confirm'));
      await Promise.resolve();
    });
    expect(mockReset).toHaveBeenCalledWith(SESSION_ID);
  });

  it('offers no reset to a member who is not the admin', async () => {
    mockOnyx[SHARED_KEY] = sharedDocument({admin_uid: 'uid-other'});
    await renderScreen();
    expect(screen.getByTestId('session-invite-code')).toBeTruthy();
    expect(screen.queryByTestId('session-invite-reset')).toBeNull();
  });

  it('says it is offline instead of waiting for a code it cannot fetch', async () => {
    mockIsOffline = true;
    await renderScreen();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByTestId('session-invite-offline')).toBeTruthy();
    expect(screen.queryByTestId('session-invite-code')).toBeNull();
    expect(isDisabled('session-invite-share')).toBe(true);
  });

  it('still shows a code this device holds while offline', async () => {
    mockIsOffline = true;
    mockOnyx[SHARED_KEY] = sharedDocument();
    await renderScreen();
    expect(screen.getByTestId('session-invite-code').props.children).toBe(
      'ABC 234',
    );
  });

  it('says the session has ended, with nothing to share or retry', async () => {
    mockFetch.mockRejectedValue({kind: 'conflict'});
    await renderScreen();

    expect(screen.getByTestId('session-invite-error').props.children).toBe(
      'sharedSessionLive.inviteScreen.error.ended',
    );
    expect(screen.queryByTestId('session-invite-retry')).toBeNull();
    expect(isDisabled('session-invite-share')).toBe(true);
    expect(isDisabled('session-invite-friends')).toBe(true);
  });

  it('hides a code the user may no longer show', async () => {
    mockOnyx[SHARED_KEY] = sharedDocument({admin_uid: 'uid-other'});
    mockFetch.mockRejectedValue({kind: 'unable'});
    await renderScreen();

    expect(screen.queryByTestId('session-invite-code')).toBeNull();
    expect(screen.getByTestId('session-invite-error').props.children).toBe(
      'sharedSessionLive.inviteScreen.error.notAllowed',
    );
  });

  it('offers another try after a failure that may pass', async () => {
    mockFetch.mockRejectedValueOnce({kind: 'unknown'});
    await renderScreen();
    expect(screen.queryByTestId('session-invite-code')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByTestId('session-invite-retry'));
      await Promise.resolve();
    });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('session-invite-code').props.children).toBe(
      'ABC 234',
    );
  });

  describe('while in another live shared session', () => {
    const agree = () =>
      act(async () => {
        fireEvent.press(screen.getByTestId('session-invite-leave-and-share'));
        await Promise.resolve();
      });

    it('shares nothing until the user agrees to leave that one', async () => {
      mockCurrent = {sessionId: 'other', notice: "You'll leave Sam's session."};
      await renderScreen();
      expect(mockFetch).not.toHaveBeenCalled();
      expect(screen.getByTestId('session-invite-leave').props.children).toBe(
        "You'll leave Sam's session.",
      );
      expect(screen.queryByTestId('session-invite-qr')).toBeNull();
      expect(isDisabled('session-invite-share')).toBe(true);

      await agree();
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(SESSION_ID, 'other');
      expect(screen.queryByTestId('session-invite-leave')).toBeNull();
      expect(screen.getByTestId('session-invite-qr')).toBeTruthy();
    });

    it('asks when only the server knew, and then leaves that one', async () => {
      mockFetch.mockRejectedValueOnce({
        kind: 'leave_current_required',
        currentSessionId: 'elsewhere',
      });
      await renderScreen();
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('session-invite-leave').props.children).toBe(
        'leave elsewhere',
      );
      expect(screen.queryByTestId('session-invite-error')).toBeNull();

      await agree();
      expect(mockFetch).toHaveBeenLastCalledWith(SESSION_ID, 'elsewhere');
      expect(screen.getByTestId('session-invite-qr')).toBeTruthy();
    });

    it('says a joined session has to be left first, with no way to try again', async () => {
      mockFetch.mockRejectedValueOnce({kind: 'leave_joined_required'});
      await renderScreen();
      expect(screen.getByTestId('session-invite-error').props.children).toBe(
        'joinedSession.error.leaveToShare',
      );
      expect(screen.queryByTestId('session-invite-retry')).toBeNull();
    });

    it('says the drinks are still saving, and tries again', async () => {
      mockCurrent = {sessionId: 'other', notice: "You'll leave Sam's session."};
      mockFetch.mockRejectedValueOnce({kind: 'still_saving'});
      await renderScreen();
      await agree();
      expect(screen.getByTestId('session-invite-error').props.children).toBe(
        'sharedSessionJoin.error.stillSaving',
      );

      await act(async () => {
        fireEvent.press(screen.getByTestId('session-invite-retry'));
        await Promise.resolve();
      });
      expect(mockFetch).toHaveBeenLastCalledWith(SESSION_ID, 'other');
      expect(screen.getByTestId('session-invite-qr')).toBeTruthy();
    });

    it('has nothing to ask about one they have just left', async () => {
      mockCurrent = {sessionId: 'other', notice: undefined};
      await renderScreen();
      expect(mockFetch).toHaveBeenCalledWith(SESSION_ID, 'other');
      expect(screen.getByTestId('session-invite-qr')).toBeTruthy();
    });

    it('asks nothing for a session that is shared already', async () => {
      mockCurrent = {sessionId: 'other', notice: "You'll leave Sam's session."};
      mockOnyx[ONYXKEYS.ONGOING_SESSION_DATA] = {id: SESSION_ID, shared: true};
      await renderScreen();
      expect(screen.queryByTestId('session-invite-leave')).toBeNull();
      expect(mockFetch).toHaveBeenCalledWith(SESSION_ID, undefined);
    });
  });

  it('leads to nearby friends, where that is on', async () => {
    await renderScreen();
    expect(screen.queryByText('nearbyFriends.title')).toBeNull();
    screen.unmount();

    mockIsNearbyEnabled = true;
    await renderScreen();
    fireEvent.press(screen.getByText('nearbyFriends.title'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PRIVACY_NEARBY_FRIENDS,
    );
  });

  it('is not there with shared sessions off', async () => {
    mockIsEnabled = false;
    await renderScreen();
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
