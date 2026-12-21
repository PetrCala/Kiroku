/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A member of someone else's live shared session can't end it, so the
 * session screen has no "End session" for them. Where it would be, a line
 * says who ends it: the host by name, or "the host" when the name isn't
 * known. The host, a solo session's owner and anyone editing a past session
 * keep their button and get no line.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import type {SharedSessionAccess} from '@hooks/useSharedSessionAccess';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  clearEditBuffer: jest.fn(),
  isSessionStored: jest.fn(() => true),
  removeDrinkingSessionData: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  holdSessionDelete: jest.fn(),
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'Web',
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Friday', day: 'Dec 11', units: '6 units'}),
}));
// Every style is a stand-in, callable too: the older layout builds some
// styles from functions.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
const mockPreferences = {
  drinks_to_units: {beer: 1},
  units_to_colors: {yellow: 5, orange: 10},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
let mockShowCaptureUI = true;
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => mockShowCaptureUI,
}));
let mockAccess: SharedSessionAccess;
jest.mock('@hooks/useSharedSessionAccess', () => ({
  __esModule: true,
  default: () => mockAccess,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ElapsedTime', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypesView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FillerView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
// The legacy layout's bottom bar: its buttons and the line, as text.
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({text}: {text: string}) => <Text>{text}</Text>,
  };
});
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      testID,
      children,
    }: {
      testID?: string;
      children?: React.ReactNode;
    }) => <Text testID={testID}>{children}</Text>,
  };
});
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionPeopleButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDrinkList', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/RemovedDrinkToast', () => ({
  __esModule: true,
  default: () => null,
}));
type HeaderProps = {shouldShowFinish?: boolean; finishNote?: string};
let mockHeaderProps: HeaderProps | undefined;
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: (props: HeaderProps) => {
    mockHeaderProps = props;
    return null;
  },
}));
jest.mock('@components/DrinkingSessionWindow/SessionSummaryRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionTabSwipeArea', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));

const START = Date.UTC(2026, 11, 21, 18);

const live = {
  schema_version: 2,
  type: CONST.SESSION.TYPES.LIVE,
  ongoing: true,
  shared: true,
  start_time: START,
  end_time: START,
  timezone: 'Europe/Prague',
  entries: {},
} as unknown as DrinkingSession;

const past = {
  ...live,
  type: CONST.SESSION.TYPES.EDIT,
  ongoing: false,
  end_time: START + 3_600_000,
} as unknown as DrinkingSession;

function kubasSession(
  profiles: SharedSession['member_profiles'] = {
    kuba: {display_name: ' Kuba ', photo_url: ''},
    me: {display_name: 'Petr', photo_url: ''},
  },
): SharedSession {
  return {
    admin_uid: 'kuba',
    members: {
      kuba: {
        role: CONST.SESSION.MEMBER_ROLE.ADMIN,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
      me: {
        role: CONST.SESSION.MEMBER_ROLE.MEMBER,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
    },
    member_profiles: profiles,
  } as unknown as SharedSession;
}

function access(extra: Partial<SharedSessionAccess>): SharedSessionAccess {
  return {
    isShared: true,
    sharedSession: kubasSession(),
    canEnd: false,
    canInvite: true,
    ...extra,
  };
}

function renderWindow(session: DrinkingSession) {
  return render(
    <DrinkingSessionWindow
      onNavigateBack={jest.fn()}
      sessionId="s1"
      session={session}
      onyxKey={
        session.ongoing
          ? ONYXKEYS.ONGOING_SESSION_DATA
          : ONYXKEYS.EDIT_SESSION_DATA
      }
      type={
        session.ongoing ? CONST.SESSION.TYPES.LIVE : CONST.SESSION.TYPES.EDIT
      }
    />,
  );
}

const KUBA_ENDS = 'sharedSessionLive.hostEnds:{"displayName":"Kuba"}';

beforeEach(() => {
  mockShowCaptureUI = true;
  mockHeaderProps = undefined;
});

describe('who ends a shared session, for a member who cannot', () => {
  it('names the host in the header where "End session" would be', () => {
    mockAccess = access({});
    renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(false);
    expect(mockHeaderProps?.finishNote).toBe(KUBA_ENDS);
  });

  it('says "the host" when the name is not known', () => {
    // Shared sessions switched off, so the document this device holds isn't
    // used, and a host whose account is gone: the same general line.
    mockAccess = access({sharedSession: undefined});
    const {unmount} = renderWindow(live);
    expect(mockHeaderProps?.finishNote).toBe(
      'sharedSessionLive.hostEndsGeneric',
    );
    unmount();

    mockAccess = access({sharedSession: kubasSession({kuba: null})});
    renderWindow(live);
    expect(mockHeaderProps?.finishNote).toBe(
      'sharedSessionLive.hostEndsGeneric',
    );
  });

  it('gives the host and a solo owner their button and no line', () => {
    mockAccess = access({canEnd: true});
    const {unmount} = renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
    expect(mockHeaderProps?.finishNote).toBeUndefined();
    unmount();

    mockAccess = access({
      isShared: false,
      sharedSession: undefined,
      canEnd: true,
    });
    renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
    expect(mockHeaderProps?.finishNote).toBeUndefined();
  });

  it('says nothing on a past session, which anyone saves', () => {
    mockAccess = access({});
    renderWindow(past);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
    expect(mockHeaderProps?.finishNote).toBeUndefined();
  });

  it('puts the same line in the older layout, in place of the button', () => {
    mockShowCaptureUI = false;
    mockAccess = access({});
    renderWindow(live);
    expect(screen.getByTestId('session-finish-note').props.children).toBe(
      KUBA_ENDS,
    );
    expect(screen.queryByText('liveSessionScreen.endSession')).toBeNull();
  });

  it('keeps End in the older layout for the host', () => {
    mockShowCaptureUI = false;
    mockAccess = access({canEnd: true});
    renderWindow(live);
    expect(screen.queryByTestId('session-finish-note')).toBeNull();
    expect(screen.getByText('liveSessionScreen.endSession')).toBeTruthy();
  });
});
