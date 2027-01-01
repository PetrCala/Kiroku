/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The live screen's "Everyone" tab (docs/joined-sessions.md, 8.3): when it's
 * there and when not, the button in the header that opens it, and who and what is
 * on it. The words, the numbers and the styles are the real ones. How the tabs
 * move is in `SessionTabPager.test`, and what the device knows of the others in
 * `useJoinedRows.test`.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import type {TextStyle} from 'react-native';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import useOpenJoinedEntries from '@hooks/useOpenJoinedEntries';
import {raiseAppError} from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {
  acceptFriendRequest,
  clearFriendActionError,
  sendFriendRequest,
} from '@userActions/Friends';
import {
  cancelJoinedInvite,
  leaveJoinedSession,
} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, JoinedSession} from '@src/types/onyx';

const ME = 'me';
const KUBA = 'kuba';
const JANA = 'jana';
const TERKA = 'terka';
const ADAM = 'adam';
const MINE = '-Nmine';
const LINK = '-Nlink1';
const NOW = Date.UTC(2026, 11, 26, 21, 0, 0);
const HOUR = 60 * 60 * 1000;

let mockLocale: 'en' | 'cs_cz' = 'en';
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<{
    translate: (locale: string, key: string, params?: unknown) => string;
  }>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (key: string, params?: unknown) =>
        translate(mockLocale, key, params),
      preferredLocale: mockLocale,
    }),
  };
});
// Times are in the account's timezone.
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
let mockOnyx: Record<string, unknown> = {};
const mockReaders = new Set<() => void>();
jest.mock('react-native-onyx', () => {
  const {useSyncExternalStore} = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    // Like the real one, it renders again only for a change of its own key.
    useOnyx: (
      key: string,
      options?: {selector?: (value: unknown) => unknown},
    ) => {
      const value = useSyncExternalStore(
        onChange => {
          mockReaders.add(onChange);
          return () => mockReaders.delete(onChange);
        },
        () => mockOnyx[key],
      );
      return [
        options?.selector ? options.selector(value) : value,
        {status: 'loaded'},
      ];
    },
    default: {
      connect: jest.fn(),
      connectWithoutView: jest.fn(),
      merge: jest.fn(),
      METHOD: {MERGE: 'merge', SET: 'set'},
    },
  };
});
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getOverlappingItemStyle: () => ({}),
    getTextColorStyle: (color: string) => ({color}),
  }),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 812, windowWidth: 375}),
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
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => true,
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
jest.mock('@hooks/useSharedSessionAccess', () => ({
  __esModule: true,
  default: (_: string, own: DrinkingSession) => ({
    isShared: !!own.shared,
    sharedSession: undefined,
    canEnd: true,
    canInvite: false,
    canLeave: false,
    canRename: true,
    canSetTimes: true,
    formerStatus: undefined,
  }),
}));
let mockAge: {asOf?: number | null; statedAsOf?: number | null} = {};
jest.mock('@hooks/useJoinedEntriesAge', () => ({
  __esModule: true,
  default: () => mockAge,
}));
jest.mock('@hooks/useIsStillInFront', () => ({
  __esModule: true,
  default: () => () => true,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
const PREFERENCES = {
  drinks_to_units: {beer: 1, wine: 1.5},
  units_to_colors: {yellow: 5, orange: 10},
};
const mockOwnPreferences = PREFERENCES;
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockOwnPreferences,
}));
let mockUserData: Record<string, unknown> = {};
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
let mockUserDataList: Record<string, unknown> = {};
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUserDataList,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({__esModule: true}));
jest.mock('@userActions/DrinkRemoval', () => ({__esModule: true}));
jest.mock('@userActions/SessionDelete', () => ({__esModule: true}));
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  cancelJoinedInvite: jest.fn(),
  leaveJoinedSession: jest.fn(),
}));
// The tabs' position is a shared value, and worklets' native part can't start
// in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);

type Stand = React.ComponentType<Record<string, unknown>>;
type NativeParts = {View: Stand; Text: Stand; Pressable: Stand};
type MenuItemParts = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
};
type ButtonParts = {
  text: string;
  accessibilityLabel?: string;
  onPress: () => void;
  isDisabled?: boolean;
  testID: string;
};
type PagerProps = {
  activeTab: string;
  addPanel: React.ReactNode;
  detailsPanel: React.ReactNode;
  everyonePanel?: React.ReactNode;
};
jest.mock('@components/DrinkingSessionWindow/SessionTabPager', () => {
  const {View} = jest.requireActual<NativeParts>('react-native');
  return {
    __esModule: true,
    // All of them stay mounted, and one shows.
    default: (panels: PagerProps) => (
      <>
        {(['add', 'details', 'everyone'] as const).map(tab => (
          <View
            key={tab}
            testID={`panel-${tab}`}
            aria-hidden={tab !== panels.activeTab}>
            {panels[`${tab}Panel`]}
          </View>
        ))}
      </>
    ),
  };
});
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: ({accessory}: {accessory: React.ReactNode}) => accessory,
}));
const mockAddPanel = jest.fn<null, [unknown]>(() => null);
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => ({
  __esModule: true,
  default: (props: unknown) => mockAddPanel(props),
}));
jest.mock('@components/DrinkingSessionWindow/SessionDrinkList', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionUndoToast', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/PouredDrinkNote', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/LeaveSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypesView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Tooltip', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: jest.requireActual<{ScrollView: React.ComponentType}>('react-native')
    .ScrollView,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<NativeParts>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock('@components/Section', () => {
  const {Text, View} = jest.requireActual<NativeParts>('react-native');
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
jest.mock('@components/MenuItem', () => {
  const {Text, Pressable} = jest.requireActual<NativeParts>('react-native');
  return {
    __esModule: true,
    default: ({title, onPress, disabled, testID}: MenuItemParts) => (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        disabled={disabled}
        testID={testID}>
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Text, Pressable} = jest.requireActual<NativeParts>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      accessibilityLabel,
      onPress,
      isDisabled,
      testID,
    }: ButtonParts) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        disabled={isDisabled}
        testID={testID}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@userActions/Friends', () => ({
  __esModule: true,
  acceptFriendRequest: jest.fn(),
  clearFriendActionError: jest.fn(),
  sendFriendRequest: jest.fn(),
}));
jest.mock('@components/OfflineWithFeedback', () => {
  const {Text} = jest.requireActual<NativeParts>('react-native');
  return {
    __esModule: true,
    default: ({
      errors,
      onClose,
      children,
    }: {
      errors?: Record<string, string> | null;
      onClose: () => void;
      children: React.ReactNode;
    }) => (
      <>
        {children}
        {Object.values(errors ?? {}).map(error => (
          <Text key={error} testID="refusal" onPress={onClose}>
            {error}
          </Text>
        ))}
      </>
    ),
  };
});
jest.mock('@components/ConfirmModal', () => {
  const {Text} = jest.requireActual<NativeParts>('react-native');
  const {useEffect, useRef} = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: function ConfirmModal({
      isVisible,
      isConfirmLoading,
      prompt,
      onConfirm,
      onCancel,
      onModalHide,
    }: {
      isVisible: boolean;
      isConfirmLoading?: boolean;
      prompt: string;
      onConfirm: () => void;
      onCancel: () => void;
      onModalHide?: () => void;
    }) {
      // Gone at once, with no animation.
      const wasVisible = useRef(false);
      useEffect(() => {
        if (wasVisible.current && !isVisible) {
          onModalHide?.();
        }
        wasVisible.current = isVisible;
      }, [isVisible, onModalHide]);
      return isVisible ? (
        <>
          <Text testID="question" aria-busy={!!isConfirmLoading}>
            {prompt}
          </Text>
          <Text testID="question-yes" onPress={onConfirm} />
          <Text testID="question-no" onPress={onCancel} />
        </>
      ) : null;
    },
  };
});

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;
const styles = createStyles(theme);

const NAMES: Record<string, string> = {
  [ME]: 'Petra',
  [KUBA]: 'Kuba',
  [JANA]: 'Jana',
  [TERKA]: 'Terka',
  [ADAM]: 'Adam',
};
const profileOf = (userID: string) => ({
  display_name: NAMES[userID],
  photo_url: '',
});

const drinks = (key: 'beer' | 'wine', count: number) => ({
  [`${key}-1`]: {
    ts: NOW - HOUR,
    key,
    count,
    source: 'phone' as const,
    author_uid: 'x',
    target_uid: 'x',
    created_at: 1,
  },
});

function session(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: MINE,
    schema_version: 2,
    start_time: NOW - 2 * HOUR,
    ongoing: true,
    timezone: 'Europe/Prague',
    type: 'live',
    joined_id: LINK,
    entries: drinks('beer', 3),
    ...overrides,
  };
}

type Member = JoinedSession['members'][string];
const active = (joinedAt: number, endedAt?: number): Member => ({
  status: 'active',
  session_id: `s${joinedAt}`,
  joined_at: joinedAt,
  ...(endedAt !== undefined && {ended_at: endedAt}),
});
const invited = (by: string): Member => ({
  status: 'invited',
  invited_by: by,
  invited_at: 1,
});

function link(members: JoinedSession['members'] | undefined): void {
  mockOnyx[`${ONYXKEYS.COLLECTION.JOINED_SESSION}${LINK}`] = members && {
    id: LINK,
    members,
    member_profiles: Object.fromEntries(
      Object.keys(NAMES).map(userID => [userID, profileOf(userID)]),
    ),
  };
}

type Seen = [
  userID: string,
  joinedAt: number,
  session: Partial<DrinkingSession>,
];
/** What a read of the others' sessions brought. */
function entries(seen: Seen[], hidden: string[] = []): void {
  mockOnyx[`${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${LINK}`] = {
    as_of: NOW,
    items: Object.fromEntries(
      seen.map(([userID, joinedAt, own]) => [
        userID,
        {
          owner_uid: userID,
          session_id: `s${joinedAt}`,
          session: {
            schema_version: 2,
            start_time: NOW - 3 * HOUR,
            ongoing: true,
            type: 'live',
            ...own,
          },
        },
      ]),
    ),
    others: Object.fromEntries(
      hidden.map(userID => [userID, profileOf(userID)]),
    ),
  };
}

type WindowProps = React.ComponentProps<typeof DrinkingSessionWindow>;
const live = (own: DrinkingSession, type: WindowProps['type'] = 'live') => (
  <DrinkingSessionWindow
    onNavigateBack={jest.fn()}
    sessionId={MINE}
    session={own}
    onyxKey={ONYXKEYS.ONGOING_SESSION_DATA}
    type={type}
  />
);

const HIDDEN = {includeHiddenElements: true};
/** Tell everybody who reads it that what's on the device has changed. */
const arrive = () => act(async () => mockReaders.forEach(tell => tell()));
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const getTabs = () =>
  screen
    .getAllByTestId(/^session-tab-(?!mark)/)
    .map(tab => String((tab.props as {testID: string}).testID).slice(12));
const isOnAdd = () => !!screen.queryByTestId('panel-add');

/** Everybody on the tab, from the top. */
const getOrder = () =>
  screen
    .getAllByTestId(/^joined-(page-part|pending|page-other)-/)
    .map(row => (row.props as {testID: string}).testID.replace('joined-', ''));
const unitsOf = (userID: string) =>
  within(screen.getByTestId(`joined-page-part-${userID}`)).getByTestId(
    'session-number-units',
  );
const rowOf = (userID: string) =>
  within(screen.getByTestId(`joined-page-part-${userID}`));

async function openTab(own = session()) {
  const view = render(live(own));
  await press('session-tab-everyone');
  return view;
}

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
  jest.clearAllMocks();
  mockLocale = 'en';
  mockOnyx = {};
  mockAge = {};
  mockIsOffline = false;
  mockAreJoinedOn = true;
  mockUserData = {friends: {[KUBA]: true, [JANA]: true, [TERKA]: true}};
  mockUserDataList = Object.fromEntries(
    Object.keys(NAMES).map(userID => [
      userID,
      {profile: profileOf(userID), preferences: PREFERENCES},
    ]),
  );
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  jest.mocked(leaveJoinedSession).mockResolvedValue({kind: 'ok'});
  jest.mocked(cancelJoinedInvite).mockResolvedValue({kind: 'ok'});
});
afterEach(() => jest.useRealTimers());

describe('the tab', () => {
  const TWO = ['add', 'details'];
  const THREE = [...TWO, 'everyone'];

  it('is there with somebody else, whether they are still out or not', () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    const {rerender} = render(live(session()));
    expect(getTabs()).toEqual(THREE);
    link({[ME]: active(1), [KUBA]: active(2, NOW)});
    rerender(live(session()));
    expect(getTabs()).toEqual(THREE);
    expect(screen.getByTestId('session-members-button')).toBeTruthy();
  });

  it("isn't there on your own, in Czech or not", () => {
    mockLocale = 'cs_cz';
    render(live(session({joined_id: undefined})));
    expect(getTabs()).toEqual(TWO);
    expect(screen.getByTestId('session-invite-button')).toBeTruthy();
  });

  it.each([
    ['en', 'Everyone', 'See photos and captions'],
    ['cs_cz', 'Všichni', 'Zobrazit fotky a popisky'],
  ] as const)('has its words in %s', async (locale, name, pageRow) => {
    mockLocale = locale;
    link({[ME]: active(1), [KUBA]: active(2)});
    await openTab();
    expect(
      within(screen.getByTestId('session-tab-everyone')).getByText(name),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('session-everyone-page')).getByText(pageRow),
    ).toBeTruthy();
  });

  it.each<[string, () => DrinkingSession, WindowProps['type']?]>([
    ['the link is on the device', () => session()],
    [
      'somebody who was asked has joined',
      () => {
        link({[ME]: active(1), [KUBA]: invited(ME)});
        return session();
      },
    ],
    [
      'the user is in the link',
      () => {
        link({[KUBA]: active(2), [JANA]: active(3)});
        return session();
      },
    ],
  ])('waits until %s', async (_, prepare) => {
    render(live(prepare()));
    expect(getTabs()).toEqual(TWO);
    expect(screen.queryByTestId('session-members-button')).toBeNull();
    await press('session-invite-button');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(MINE),
    );
  });

  it("isn't there in a shared session, even with a link still on it", () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    render(live(session({shared: true, joined_id: LINK})));
    expect(getTabs()).toEqual(TWO);
    expect(useOpenJoinedEntries).not.toHaveBeenCalled();
  });

  it("isn't there in a past session, or with the flag off", () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    const {rerender} = render(live(session({ongoing: false}), 'edit'));
    expect(getTabs()).toEqual(TWO);
    mockAreJoinedOn = false;
    rerender(live(session()));
    expect(getTabs()).toEqual(TWO);
    expect(useOpenJoinedEntries).not.toHaveBeenCalled();
  });

  it('is opened by the button in the header, which stays where it is', async () => {
    link({[ME]: active(1), [KUBA]: active(2), [JANA]: invited(ME)});
    render(live(session()));
    expect(screen.getByTestId('session-members-count')).toHaveTextContent('2');
    await press('session-members-button');
    expect(screen.getByTestId('panel-everyone')).toBeTruthy();
    expect(isOnAdd()).toBe(false);
    await press('session-members-button');
    expect(screen.getByTestId('panel-everyone')).toBeTruthy();
    expect(Navigation.navigate).not.toHaveBeenCalled();
  });

  it('reads the others only while it is in front', async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    render(live(session()));
    expect(useOpenJoinedEntries).toHaveBeenLastCalledWith(undefined);
    await press('session-tab-everyone');
    expect(useOpenJoinedEntries).toHaveBeenLastCalledWith(LINK);
    await press('session-tab-add');
    expect(useOpenJoinedEntries).toHaveBeenLastCalledWith(undefined);
  });

  it.each([
    ['the last other one leaves', () => link({[ME]: active(1)})],
    ['the link is gone', () => link(undefined)],
    [
      'the flag goes off',
      () => {
        mockAreJoinedOn = false;
      },
    ],
  ])('goes, and leaves the user on Add, when %s', async (_, change) => {
    link({[ME]: active(1), [KUBA]: active(2)});
    const {rerender} = await openTab();
    expect(isOnAdd()).toBe(false);
    change();
    rerender(live(session()));
    expect(getTabs()).toEqual(TWO);
    expect(isOnAdd()).toBe(true);

    // Somebody who comes later doesn't take them back there.
    mockAreJoinedOn = true;
    link({[ME]: active(1), [JANA]: active(2)});
    rerender(live(session()));
    expect(getTabs()).toEqual(THREE);
    expect(isOnAdd()).toBe(true);
  });
});

describe('what is on it', () => {
  it("has the user's own number, the same as on Add, and as it changes", async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    entries([[KUBA, 2, {entries: drinks('wine', 2)}]]);
    const {rerender} = await openTab();
    const onAdd = () => screen.getByTestId('session-total-units', HIDDEN);
    expect(unitsOf(ME)).toHaveTextContent('3');
    expect(onAdd()).toHaveTextContent('3');

    const more = {...drinks('beer', 4), ...drinks('wine', 1)};
    rerender(live(session({entries: more})));
    expect(unitsOf(ME)).toHaveTextContent('5.5');
    expect(onAdd()).toHaveTextContent('5.5');
    // They're looking at it already.
    expect(screen.queryByTestId(`joined-page-open-${ME}`)).toBeNull();
  });

  it("takes somebody else's drink without drawing the Add tab again", async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    entries([[KUBA, 2, {entries: drinks('wine', 2)}]]);
    await openTab();
    expect(unitsOf(KUBA)).toHaveTextContent('3');
    mockAddPanel.mockClear();
    entries([[KUBA, 2, {entries: drinks('wine', 3)}]]);
    await arrive();
    expect(unitsOf(KUBA)).toHaveTextContent('4.5');
    expect(mockAddPanel).not.toHaveBeenCalled();

    await press('session-tab-add');
    mockAddPanel.mockClear();
    entries([[KUBA, 2, {entries: drinks('wine', 4)}]]);
    await arrive();
    expect(mockAddPanel).not.toHaveBeenCalled();
    expect(
      within(
        screen.getByTestId(`joined-page-part-${KUBA}`, HIDDEN),
      ).getByTestId('session-number-units', HIDDEN),
    ).toHaveTextContent('6');
  });

  it('has a row for everybody, by who is still out and never by units', async () => {
    link({
      [KUBA]: active(1, NOW - HOUR),
      [ME]: active(2),
      [TERKA]: active(3),
      [JANA]: active(4),
    });
    entries([
      [
        KUBA,
        1,
        {ongoing: false, end_time: NOW - HOUR, entries: drinks('beer', 9)},
      ],
      [TERKA, 3, {entries: drinks('beer', 1), name: 'Pub', caption: 'Cheers'}],
      [JANA, 4, {entries: drinks('wine', 4)}],
    ]);
    await openTab();
    expect(getOrder()).toEqual([
      'page-part-me',
      'page-part-terka',
      'page-part-jana',
      'page-part-kuba',
    ]);
    expect(unitsOf(TERKA)).toHaveTextContent('1');
    expect(rowOf(TERKA).getByText('Live')).toBeTruthy();
    // Nobody's row says for how long they've been out.
    expect(rowOf(TERKA).getByTestId('joined-page-details')).toHaveTextContent(
      '',
    );
    expect(rowOf(KUBA).queryByText('Live')).toBeNull();
    expect(rowOf(KUBA).getByTestId('joined-page-details')).toHaveTextContent(
      /^Ended at [^·]+$/,
    );
    // What they called it and wrote is a tap away, and so is "...".
    expect(screen.queryByText(/Pub/)).toBeNull();
    expect(screen.queryByText('Cheers')).toBeNull();
    expect(screen.queryByTestId(/^session-feed-menu-/)).toBeNull();

    await press(`joined-page-open-${JANA}`);
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s4', JANA),
    );
    await press(`joined-page-face-${JANA}`);
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.PROFILE.getRoute(JANA),
    );
    // Your own row is no button here, and neither is your face on it.
    expect(screen.queryByTestId(`joined-page-face-${ME}`)).toBeNull();
  });

  it("says no more than a name of somebody whose session can't be seen", async () => {
    mockUserData = {
      friends: {[KUBA]: true},
      friend_requests: {[JANA]: CONST.FRIEND_REQUEST_STATUS.SENT},
    };
    link({
      [ME]: active(1),
      [KUBA]: active(2),
      [ADAM]: active(3),
      [JANA]: active(4, NOW),
    });
    entries([], [KUBA, ADAM, JANA]);
    await openTab();
    expect(getOrder()).toEqual([
      'page-part-me',
      'page-other-adam',
      'page-other-kuba',
      'page-other-jana',
    ]);
    const other = (userID: string) =>
      within(screen.getByTestId(`joined-page-other-${userID}`));
    expect(other(KUBA).getByText('Live')).toBeTruthy();
    expect(other(JANA).getByText(/^Ended at /)).toBeTruthy();
    expect(screen.getAllByTestId('session-number-units')).toHaveLength(1);
    // Only somebody who isn't a friend can be added.
    expect(other(ADAM).getByText('Add friend')).toBeTruthy();
    expect(other(JANA).getByText('Request sent')).toBeTruthy();
    expect(other(KUBA).queryByTestId(/^joined-friend-/)).toBeNull();
  });

  it('keeps a place for friends until the first read, and nobody jumps up', async () => {
    mockAge = {asOf: null};
    link({
      [ME]: active(1),
      [ADAM]: active(2),
      [KUBA]: active(3),
      [JANA]: active(4, NOW),
      [TERKA]: active(5),
    });
    const {rerender} = await openTab();
    expect(getOrder()).toEqual([
      'page-part-me',
      'pending-kuba',
      'pending-terka',
      'pending-jana',
      'page-other-adam',
    ]);
    expect(
      within(screen.getByTestId('joined-pending-kuba')).getByText('Live'),
    ).toBeTruthy();
    expect(screen.getAllByTestId('session-number-units')).toHaveLength(1);

    mockAge = {};
    entries(
      [
        [TERKA, 5, {entries: drinks('beer', 7), start_time: NOW - 9 * HOUR}],
        [KUBA, 3, {entries: drinks('beer', 1)}],
        [JANA, 4, {ongoing: false, end_time: NOW}],
      ],
      [ADAM],
    );
    rerender(live(session()));
    expect(getOrder()).toEqual([
      'page-part-me',
      'page-part-kuba',
      'page-part-terka',
      'page-part-jana',
      'page-other-adam',
    ]);
  });

  it("keeps the place too while it can't count somebody's drinks yet", async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    entries([[KUBA, 2, {entries: drinks('beer', 1)}]]);
    mockUserDataList = {[ME]: mockUserDataList[ME]};
    await openTab();
    expect(getOrder()).toEqual(['page-part-me', 'pending-kuba']);
    expect(
      within(screen.getByTestId('joined-pending-kuba')).getByText('Kuba'),
    ).toBeTruthy();
  });

  it('says how old the others are, and never of the own number', async () => {
    const asOf = NOW - HOUR;
    mockAge = {asOf, statedAsOf: asOf};
    mockIsOffline = true;
    link({[ME]: active(1), [KUBA]: active(2)});
    entries([[KUBA, 2, {entries: drinks('beer', 2)}]]);
    await openTab();
    expect(rowOf(KUBA).queryByText('Live')).toBeNull();
    expect(rowOf(KUBA).getByTestId('joined-page-details')).toHaveTextContent(
      /^as of [^·]+$/,
    );
    const colorOf = (userID: string) =>
      StyleSheet.flatten(unitsOf(userID).props.style as TextStyle).color;
    expect(colorOf(KUBA)).toBe(theme.icon);
    expect(colorOf(ME)).toBe(theme.text);
    expect(rowOf(ME).getByText('Live')).toBeTruthy();
    // A screen reader says the same.
    const label = String(
      screen.getByTestId(`joined-page-open-${KUBA}`).props.accessibilityLabel,
    );
    expect(label).toMatch(/^Kuba, as of [^,]+, 2 units, Beer/);
    expect(label).not.toContain('Live');
  });

  it('lists who was asked, with a way to take that back', async () => {
    link({[ME]: active(1), [KUBA]: active(2), [JANA]: invited(ME)});
    await openTab();
    expect(getOrder()).not.toContain('pending-jana');
    await press(`joined-take-back-${JANA}`);
    expect(cancelJoinedInvite).toHaveBeenCalledWith(LINK, JANA);
  });

  it('says when an invite can’t be taken back, for as long as it matters', async () => {
    const invite = (...userIDs: string[]) =>
      link({
        [ME]: active(1),
        [KUBA]: active(2),
        ...Object.fromEntries(userIDs.map(userID => [userID, invited(ME)])),
      });
    invite(JANA, TERKA);
    await openTab();
    jest
      .mocked(cancelJoinedInvite)
      .mockResolvedValue({kind: 'unknown'} as never);
    await press(`joined-take-back-${JANA}`);
    expect(screen.getByTestId('joined-take-back-error')).toBeTruthy();

    // They've answered, and what went wrong isn't about anybody else.
    invite(TERKA);
    await arrive();
    expect(screen.queryByTestId('joined-take-back-error')).toBeNull();
    invite(TERKA, JANA);
    await arrive();
    expect(screen.queryByTestId('joined-take-back-error')).toBeNull();

    // Nor when there was nobody else.
    await press(`joined-take-back-${JANA}`);
    expect(screen.getByTestId('joined-take-back-error')).toBeTruthy();
    invite();
    await arrive();
    invite(JANA);
    await arrive();
    expect(screen.queryByTestId('joined-take-back-error')).toBeNull();
  });

  it('leads to inviting and to the page with the photos and captions', async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    await openTab();
    await press('session-everyone-invite');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(MINE),
    );
    await press('session-everyone-page');
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      ROUTES.JOINED_SESSION.getRoute(LINK),
    );
  });
});

describe('becoming friends', () => {
  const metadata = (userID: string, value: Record<string, unknown> | null) => {
    mockOnyx[ONYXKEYS.FRIENDS_METADATA] = {[userID]: value};
  };
  const REFUSED = {errors: {'1': 'No luck'}};

  beforeEach(() => {
    link({[ME]: active(1), [KUBA]: active(2), [ADAM]: active(3)});
    entries([], [KUBA, ADAM]);
    mockUserData = {friends: {[TERKA]: true}};
  });

  it('says who each button is for', async () => {
    mockUserData = {
      friends: {[TERKA]: true},
      friend_requests: {[KUBA]: CONST.FRIEND_REQUEST_STATUS.RECEIVED},
    };
    await openTab();
    await act(async () => {
      fireEvent.press(
        screen.getByRole('button', {name: 'Add Adam as a friend'}),
      );
      fireEvent.press(
        screen.getByRole('button', {name: 'Accept request, Kuba'}),
      );
    });
    expect(sendFriendRequest).toHaveBeenCalledWith(ADAM);
    expect(acceptFriendRequest).toHaveBeenCalledWith(KUBA);
  });

  it('takes one answer to a request until the server has said, or refused', async () => {
    mockUserData = {
      friend_requests: {[KUBA]: CONST.FRIEND_REQUEST_STATUS.RECEIVED},
    };
    metadata(KUBA, {pendingAction: 'update'});
    await openTab();
    const button = () => screen.getByTestId(`joined-friend-accept-${KUBA}`);
    expect(button()).toBeDisabled();
    await press(`joined-friend-accept-${KUBA}`);
    expect(acceptFriendRequest).not.toHaveBeenCalled();

    metadata(KUBA, {pendingAction: 'update', ...REFUSED});
    await arrive();
    expect(button()).toBeEnabled();
    await act(async () => {
      fireEvent.press(screen.getByText('No luck'));
    });
    expect(clearFriendActionError).toHaveBeenCalledWith(KUBA, 'update');
  });

  it('says that a request was refused, and lets it be sent again', async () => {
    mockUserData = {
      friend_requests: {[ADAM]: CONST.FRIEND_REQUEST_STATUS.SENT},
    };
    metadata(ADAM, {pendingAction: 'add'});
    await openTab();
    expect(screen.queryByTestId(`joined-friend-add-${ADAM}`)).toBeNull();
    expect(screen.getByText('Request sent')).toBeTruthy();

    metadata(ADAM, {pendingAction: 'add', ...REFUSED});
    await arrive();
    expect(screen.getByText('No luck')).toBeTruthy();
    await press(`joined-friend-add-${ADAM}`);
    expect(sendFriendRequest).toHaveBeenCalledWith(ADAM);
  });

  it('takes nobody for a stranger before the user’s own data is in', async () => {
    mockUserData = {};
    await openTab();
    expect(screen.getByTestId(`joined-page-other-${ADAM}`)).toBeTruthy();
    expect(screen.queryByTestId(/^joined-friend-/)).toBeNull();
  });
});

describe('leaving', () => {
  it('asks first, and then lands on Add', async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    const {rerender} = await openTab();
    await press('joined-leave');
    await press('question-no');
    expect(leaveJoinedSession).not.toHaveBeenCalled();

    await press('joined-leave');
    let answer = () => {};
    jest.mocked(leaveJoinedSession).mockReturnValueOnce(
      new Promise(resolve => {
        answer = () => resolve({kind: 'ok'});
      }),
    );
    await press('question-yes');
    expect(leaveJoinedSession).toHaveBeenCalledWith(MINE);
    expect(screen.getByTestId('question')).toBeBusy();
    expect(isOnAdd()).toBe(false);
    // What the answer brings is stored before it's told.
    link(undefined);
    rerender(live(session({joined_id: undefined})));
    await act(async () => answer());
    expect(isOnAdd()).toBe(true);
    expect(screen.queryByTestId('question')).toBeNull();
    expect(screen.getByTestId('session-invite-button')).toBeTruthy();
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });

  it("doesn't ask any more once there's nobody to leave", async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    const {rerender} = await openTab();
    await press('joined-leave');
    expect(screen.getByTestId('question')).toBeTruthy();
    link({[ME]: active(1)});
    rerender(live(session()));
    expect(screen.queryByTestId('question')).toBeNull();
    link({[ME]: active(1), [JANA]: active(2)});
    rerender(live(session()));
    expect(screen.queryByTestId('question')).toBeNull();
  });

  it('stays there, and says so, when the server refuses', async () => {
    link({[ME]: active(1), [KUBA]: active(2)});
    await openTab();
    jest
      .mocked(leaveJoinedSession)
      .mockResolvedValueOnce({kind: 'unknown'} as never);
    await press('joined-leave');
    await press('question-yes');
    expect(screen.queryByTestId('question')).toBeNull();
    expect(raiseAppError).toHaveBeenCalledTimes(1);
    expect(raiseAppError).toHaveBeenCalledWith(
      ERRORS.SESSION.LEAVE_JOINED_FAILED,
      expect.any(Error),
    );
    expect(isOnAdd()).toBe(false);
    expect(getTabs()).toEqual(['add', 'details', 'everyone']);
    // And they can try again.
    await press('joined-leave');
    expect(screen.getByTestId('question')).not.toBeBusy();
  });

  it("can't be done offline", async () => {
    mockIsOffline = true;
    link({[ME]: active(1), [KUBA]: active(2)});
    await openTab();
    await press('joined-leave');
    expect(screen.queryByTestId('question')).toBeNull();
  });
});
