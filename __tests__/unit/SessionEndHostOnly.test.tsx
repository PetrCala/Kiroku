/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A member of someone else's live shared session can't end it, so the
 * session screen has Leave for them instead of "End session", in either
 * layout. The host, a solo session's owner and anyone editing a past session
 * keep their button, and the host leaves from the Details tab. The name and the
 * times are the host's to change, and someone who is no longer in the session
 * keeps only what is theirs alone.
 *
 * And what the host's end does with a round they have only just removed, and
 * what End and Save say when there is more in the session than one can hold.
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import showAlert from '@components/Alert';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import useOpenJoinedEntries from '@hooks/useOpenJoinedEntries';
import type {SharedSessionAccess} from '@hooks/useSharedSessionAccess';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';

let mockHeldRemoval: {sessionId: string; entryIds: string[]} | undefined;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: (key: string) => [
    key === 'heldDrinkRemoval' ? mockHeldRemoval : undefined,
    {status: 'loaded'},
  ],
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
  saveDrinkingSessionData: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkRemoval', () => ({
  sendHeldDrinkRemoval: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  dismissSessionOpRejection: jest.fn(),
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
jest.mock('@hooks/useOpenJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenJoinedEntries', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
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
// The legacy layout's bottom bar: its buttons, as text.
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
jest.mock('@components/DrinkingSessionWindow/LivePeopleButton', () => ({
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
jest.mock('@components/DrinkingSessionWindow/SessionUndoToast', () => ({
  __esModule: true,
  default: () => null,
}));
type HeaderProps = {
  shouldShowFinish?: boolean;
  canRename?: boolean;
  isFinishDisabled?: boolean;
  onFinishPress?: () => void;
  onLeavePress?: () => void;
};
let mockHeaderProps: HeaderProps | undefined;
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: (props: HeaderProps) => {
    mockHeaderProps = props;
    return null;
  },
}));
jest.mock('@components/DrinkingSessionWindow/LivePeopleCard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionSummaryRow', () => ({
  __esModule: true,
  default: () => null,
}));
// The tabs' position is a shared value, and worklets' native part can't start
// in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/DrinkingSessionWindow/SessionTabPager', () => ({
  __esModule: true,
  default: ({
    activeTab,
    addPanel,
    detailsPanel,
  }: {
    activeTab: string;
    addPanel: React.ReactNode;
    detailsPanel: React.ReactNode;
  }) => (
    <>
      {addPanel}
      {activeTab === 'details' && detailsPanel}
    </>
  ),
}));
type TabsProps = {onTabPress: (tab: string) => void};
let mockTabsProps: TabsProps | undefined;
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => ({
  __esModule: true,
  default: (props: TabsProps) => {
    mockTabsProps = props;
    return null;
  },
}));
type DetailsProps = {
  shouldAllowTimesChange?: boolean;
  shouldAllowDiscard?: boolean;
  onLeavePress?: () => void;
  notice?: string;
};
let mockDetailsProps: DetailsProps | undefined;
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => ({
  __esModule: true,
  default: (props: DetailsProps) => {
    mockDetailsProps = props;
    return null;
  },
}));
let mockIsLeaveQuestionUp: boolean | undefined;
jest.mock('@components/SharedSession/LeaveSessionModal', () => ({
  __esModule: true,
  default: ({isVisible}: {isVisible: boolean}) => {
    mockIsLeaveQuestionUp = isVisible;
    return null;
  },
}));
type ConfirmProps = {isVisible: boolean; title: string; onConfirm: () => void};
let mockConfirm: ConfirmProps | undefined;
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ConfirmProps) => {
    if (props.isVisible) {
      mockConfirm = props;
    }
    return null;
  },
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

const kubasSession = {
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
} as unknown as SharedSession;

function access(extra: Partial<SharedSessionAccess>): SharedSessionAccess {
  return {
    isShared: true,
    sharedSession: kubasSession,
    canEnd: false,
    canInvite: true,
    isAdmin: false,
    isActiveMember: true,
    canLeave: true,
    canManageMembers: false,
    canRename: false,
    canSetTimes: false,
    formerStatus: undefined,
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

beforeEach(() => {
  mockShowCaptureUI = true;
  mockHeaderProps = undefined;
  mockTabsProps = undefined;
  mockDetailsProps = undefined;
  mockIsLeaveQuestionUp = undefined;
  mockHeldRemoval = undefined;
  mockConfirm = undefined;
});

/** What the host may do. */
const asHost: Partial<SharedSessionAccess> = {
  canEnd: true,
  isAdmin: true,
  canManageMembers: true,
  canRename: true,
  canSetTimes: true,
};

const openDetails = () =>
  act(() => mockTabsProps?.onTabPress(CONST.SESSION.SCREEN_TABS.DETAILS));

describe('ending a shared session', () => {
  it('is not offered to a member of a live one', () => {
    mockAccess = access({});
    renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(false);
  });

  it('is offered to the host, and to the owner of a solo session', () => {
    mockAccess = access({canEnd: true});
    const {unmount} = renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
    unmount();

    mockAccess = access({
      isShared: false,
      sharedSession: undefined,
      canEnd: true,
    });
    renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
  });

  it('leaves a past session its Save, which is anyone’s', () => {
    mockAccess = access({});
    renderWindow(past);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
  });

  it('follows the same rules in the older layout', () => {
    mockShowCaptureUI = false;
    mockAccess = access({});
    const {unmount} = renderWindow(live);
    expect(screen.queryByText('liveSessionScreen.endSession')).toBeNull();
    unmount();

    mockAccess = access({canEnd: true});
    renderWindow(live);
    expect(screen.getByText('liveSessionScreen.endSession')).toBeTruthy();
  });
});

describe('leaving a shared session', () => {
  it('is in the header for a member, and asks first', () => {
    mockAccess = access({});
    renderWindow(live);
    expect(mockIsLeaveQuestionUp).toBe(false);
    act(() => mockHeaderProps?.onLeavePress?.());
    expect(mockIsLeaveQuestionUp).toBe(true);
    openDetails();
    expect(mockDetailsProps?.onLeavePress).toBeUndefined();
  });

  it('is in the details for the host, whose header ends the session', () => {
    mockAccess = access(asHost);
    renderWindow(live);
    expect(mockHeaderProps?.shouldShowFinish).toBe(true);
    openDetails();
    expect(mockDetailsProps?.shouldAllowDiscard).toBe(false);
    act(() => mockDetailsProps?.onLeavePress?.());
    expect(mockIsLeaveQuestionUp).toBe(true);
  });

  it('is not offered where there is nothing to leave', () => {
    mockAccess = access({canLeave: false});
    renderWindow(live);
    expect(mockHeaderProps?.onLeavePress).toBeUndefined();
  });

  it('is in the older layout too', () => {
    mockShowCaptureUI = false;
    mockAccess = access({});
    renderWindow(live);
    expect(screen.getByText('sharedSessionAdmin.leave')).toBeTruthy();
  });
});

describe('the name and the times of a shared session', () => {
  it('are the host’s to change, live or ended', () => {
    [live, past].forEach(session => {
      mockAccess = access(asHost);
      const {unmount} = renderWindow(session);
      openDetails();
      expect(mockHeaderProps?.canRename).toBe(true);
      expect(mockDetailsProps?.shouldAllowTimesChange).toBe(true);
      unmount();

      mockAccess = access({});
      const {unmount: unmountMember} = renderWindow(session);
      openDetails();
      expect(mockHeaderProps?.canRename).toBe(false);
      expect(mockDetailsProps?.shouldAllowTimesChange).toBe(false);
      unmountMember();
    });
  });
});

describe('someone who is no longer in the session', () => {
  const former = access({
    sharedSession: undefined,
    canInvite: false,
    isActiveMember: false,
    canLeave: false,
    formerStatus: CONST.SHARED_SESSION.MEMBER_STATUS.LEFT,
  });

  it('edits only what is theirs, says so, and can save without a drink', () => {
    mockAccess = former;
    renderWindow(past);
    expect(mockTabsProps).toBeUndefined();
    expect(mockDetailsProps?.notice).toContain('sharedSessionAdmin.leftAt');
    expect(mockDetailsProps?.shouldAllowTimesChange).toBe(false);
    expect(mockHeaderProps?.canRename).toBe(false);
    expect(mockHeaderProps?.isFinishDisabled).toBe(false);
  });

  it('keeps the live screen as it was while it goes away', () => {
    mockAccess = former;
    renderWindow(live);
    expect(mockTabsProps).toBeDefined();
    expect(mockDetailsProps).toBeUndefined();
  });
});

describe('ending a session right after removing a round from it', () => {
  it('sends the removal first, and saves the session without the round', async () => {
    const order: string[] = [];
    jest
      .mocked(DrinkRemoval.sendHeldDrinkRemoval)
      .mockImplementation(() => order.push('removal'));
    jest.mocked(DS.saveDrinkingSessionData).mockImplementation(() => {
      order.push('end');
      return Promise.resolve();
    });
    const drink = {
      ts: START,
      key: 'beer',
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: 'me',
      target_uid: 'me',
      created_at: START,
    };
    mockAccess = access({canEnd: true});
    mockHeldRemoval = {sessionId: 's1', entryIds: ['inRound', 'janas']};
    renderWindow({
      ...live,
      entries: {kept: drink, inRound: {...drink, round_id: 'round-1'}},
    } as unknown as DrinkingSession);

    act(() => mockHeaderProps?.onFinishPress?.());
    expect(mockConfirm?.title).toBe('liveSessionScreen.endSessionPrompt');
    await act(async () => {
      mockConfirm?.onConfirm();
      await Promise.resolve();
    });

    expect(order).toEqual(['removal', 'end']);
    const [, saved] = jest.mocked(DS.saveDrinkingSessionData).mock.calls[0];
    expect(saved.entries?.inRound?.deleted).toBe(true);
    expect(saved.entries?.kept?.deleted).toBeUndefined();
  });
});

describe('a session over the most units one can hold', () => {
  const withTooMany = (session: DrinkingSession, pouredBy?: string) =>
    ({
      ...session,
      shared: undefined,
      entries: {
        many: {
          ts: START,
          key: 'beer',
          count: CONST.MAX_ALLOWED_UNITS + 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          ...(pouredBy && {poured_by: pouredBy}),
        },
      },
    }) as unknown as DrinkingSession;

  beforeEach(() => {
    jest.mocked(showAlert).mockClear();
    jest.mocked(DS.saveDrinkingSessionData).mockClear();
    mockAccess = access({
      isShared: false,
      sharedSession: undefined,
      canEnd: true,
    });
  });

  const expectToldWhy = (message = 'message') => {
    expect(showAlert).toHaveBeenCalledTimes(1);
    expect(showAlert).toHaveBeenCalledWith(
      'liveSessionScreen.tooManyUnits.title',
      `liveSessionScreen.tooManyUnits.${message}:{"maxUnits":${CONST.MAX_ALLOWED_UNITS}}`,
    );
    expect(DS.saveDrinkingSessionData).not.toHaveBeenCalled();
  };

  it('says why it can’t be ended', async () => {
    renderWindow(withTooMany(live));
    act(() => mockHeaderProps?.onFinishPress?.());
    await act(async () => {
      mockConfirm?.onConfirm();
      await Promise.resolve();
    });
    expectToldWhy();
  });

  it('says that drinks from others count when some of it came from them', async () => {
    renderWindow(withTooMany(live, 'sam'));
    act(() => mockHeaderProps?.onFinishPress?.());
    await act(async () => {
      mockConfirm?.onConfirm();
      await Promise.resolve();
    });
    expectToldWhy('messageWithPoured');
  });

  it('says why its changes can’t be saved', async () => {
    renderWindow(withTooMany(past));
    await act(async () => {
      mockHeaderProps?.onFinishPress?.();
      await Promise.resolve();
    });
    expectToldWhy();
  });
});

describe('a session joined with others', () => {
  it("asks for the others' sessions while it runs, and never afterwards", () => {
    mockAccess = access({isShared: false, sharedSession: undefined});
    const joined = {shared: undefined, joined_id: '-Link'};
    const {unmount} = renderWindow({...live, ...joined});
    expect(useOpenJoinedEntries).toHaveBeenLastCalledWith('-Link');
    unmount();
    renderWindow({...past, ...joined});
    expect(useOpenJoinedEntries).toHaveBeenLastCalledWith(undefined);
  });
});
