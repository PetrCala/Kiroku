/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and fixture keys are dictated from outside */

/**
 * Joining sessions (docs/joined-sessions.md, 4.2 and 4.4): by a code or link,
 * and by an invite, during the evening or once it's over. Only the network, Onyx
 * and the way out stand in. The words are the real ones.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {translate as mockTranslate} from '@libs/Localize';
import Navigation from '@libs/Navigation/Navigation';
import AcceptJoinedInviteScreen from '@screens/JoinedSession/AcceptJoinedInviteScreen';
import JoinSharedSessionScreen from '@screens/SharedSession/JoinSharedSessionScreen';
import * as DS from '@userActions/DrinkingSession';
import * as JoinedSessionActions from '@userActions/JoinedSession';
import {getSharedSessionPreview} from '@userActions/SharedSession';
import {
  navigateToJoinedSession,
  openJoinedSession,
} from '@userActions/SessionJoin';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  JoinedInvite,
  JoinedSession,
  JoinedSessionPreview,
  SharedSessionPreview,
} from '@src/types/onyx';

const ME = 'me';
const KUBA = 'kuba';
const JANA = 'jana';
const CODE = 'P5KEXN';
const LINK = '-Nlink1';
const OTHER_LINK = '-Nlink2';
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
    useOnyx: (
      key: string,
      options?: {selector?: (value: unknown) => unknown},
    ) => [
      options?.selector ? options.selector(mockOnyx[key]) : mockOnyx[key],
      {status: 'loaded'},
    ],
  };
});
let mockUser: {uid: string} | null = {uid: 'me'};
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: mockUser}}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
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
let mockAreSharedOn = true;
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSharedOn,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: () => ({pendingIDs: new Set(), retry: jest.fn()}),
}));
jest.mock('@hooks/useCurrentTime', () => ({
  __esModule: true,
  default: () => Date.now(),
}));
let mockStored: Record<string, DrinkingSession> = {};
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
let mockInvites: Record<string, JoinedInvite> = {};
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({
    friends: {kuba: true},
    joined_invites: mockInvites,
    timezone: {selected: 'Europe/Prague'},
  }),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
let mockKubasPreferences: Record<string, unknown> | undefined;
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => ({
    kuba: {
      profile: {display_name: 'Kuba', photo_url: ''},
      preferences: mockKubasPreferences,
    },
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn(), resetToHome: jest.fn()},
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@userActions/FriendInvite', () => ({
  __esModule: true,
  clearPendingInvite: jest.fn(),
  stashPendingInvite: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  navigateToEditSessionScreen: jest.fn(),
}));
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  acceptJoinedInvite: jest.fn(),
  declineJoinedInvite: jest.fn(),
  getJoinCodePreview: jest.fn(),
  joinWithCode: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  getSharedSessionPreview: jest.fn(),
  getCurrentSharedSessionId: () => undefined,
}));
jest.mock('@userActions/SessionJoin', () => ({
  __esModule: true,
  navigateToJoinedSession: jest.fn(),
  openJoinedSession: jest.fn(),
}));
jest.mock('@userActions/SharedSessionJoin', () => ({__esModule: true}));
jest.mock('@libs/SessionErrorKind', () => ({
  __esModule: true,
  getSessionErrorKind: () => 'not_found',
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
      accessibilityState?: {checked?: boolean};
    }
  >;
};
jest.mock('@components/SessionJoin/JoinSessionLayout', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      testID,
      children,
      footer,
    }: WithChildren & {footer?: React.ReactNode}) => (
      <View testID={testID}>
        {children}
        {footer}
      </View>
    ),
  };
});
jest.mock('@components/SessionJoin/SessionMemberAvatar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/JoinSessionPanel', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/JoinSessionActions', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {__esModule: true, default: () => <View testID="shared-actions" />};
});
jest.mock('@components/Social/InviteAppDownloadButtons', () => ({
  __esModule: true,
  default: () => null,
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
      testID,
      accessibilityLabel,
      ...rest
    }: WithChildren & {
      onPress: () => void;
      accessibilityLabel: string;
      'aria-checked'?: boolean;
    }) => (
      <TouchableOpacity
        accessibilityRole="radio"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{checked: rest['aria-checked']}}
        onPress={onPress}
        testID={testID}>
        {children}
      </TouchableOpacity>
    ),
  };
});

const mockPreview = jest.mocked(JoinedSessionActions.getJoinCodePreview);
const mockJoin = jest.mocked(JoinedSessionActions.joinWithCode);
const mockAccept = jest.mocked(JoinedSessionActions.acceptJoinedInvite);
const mockDecline = jest.mocked(JoinedSessionActions.declineJoinedInvite);
const mockOpenOwn = jest.mocked(openJoinedSession);

const PREVIEW: JoinedSessionPreview = {
  start_time: NOW - 80 * 60 * 1000,
  member_count: 3,
  person: {profile: {display_name: 'Kuba', photo_url: ''}},
};

function session(
  id: string,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id,
    schema_version: 2,
    start_time: NOW - 2 * HOUR,
    ongoing: true,
    timezone: 'Europe/Prague',
    type: 'live',
    entries: {},
    ...overrides,
  };
}

/** The user has this session running, on this device. */
function haveLive(live: DrinkingSession): void {
  mockOnyx[ONYXKEYS.ONGOING_SESSION_DATA] = live;
  mockStored = {...mockStored, [live.id ?? '']: live};
}

function link(
  id: string,
  others: string[],
  overrides: Partial<JoinedSession> = {},
): JoinedSession {
  const joined = {
    id,
    created_at: 1,
    members: Object.fromEntries(
      [ME, ...others].map((uid, index) => [
        uid,
        {status: 'active', session_id: `s-${uid}`, joined_at: index + 1},
      ]),
    ),
    member_profiles: {
      [KUBA]: {display_name: 'Kuba', photo_url: ''},
      [JANA]: {display_name: 'Jana', photo_url: ''},
    },
    ...overrides,
  } as unknown as JoinedSession;
  mockOnyx[`${ONYXKEYS.COLLECTION.JOINED_SESSION}${id}`] = joined;
  return joined;
}

function invite(overrides: Partial<JoinedInvite> = {}): JoinedInvite {
  return {
    joined_id: LINK,
    invited_by: KUBA,
    invited_at: NOW - HOUR,
    start_time: NOW - 2 * HOUR,
    timezone: 'Europe/Prague',
    ongoing: true,
    ...overrides,
  };
}

/** One sent after the evening of the day before. */
function pastInvite(overrides: Partial<JoinedInvite> = {}): JoinedInvite {
  return invite({
    start_time: NOW - 26 * HOUR,
    end_time: NOW - 21 * HOUR,
    ongoing: undefined,
    ...overrides,
  });
}

const CodeScreen = JoinSharedSessionScreen as unknown as React.ComponentType<{
  route: {params: {code: string}};
}>;
const InviteScreen =
  AcceptJoinedInviteScreen as unknown as React.ComponentType<{
    route: {params: {joinedId: string}};
  }>;

/** A session of the user's own that is over. */
const evening = (id: string, startHoursAgo: number, endHoursAgo: number) =>
  session(id, {
    ongoing: false,
    start_time: NOW - startHoursAgo * HOUR,
    end_time: NOW - endHoursAgo * HOUR,
  });

async function openCode() {
  const view = render(<CodeScreen route={{params: {code: CODE}}} />);
  await act(async () => {});
  return view;
}

async function openInvite() {
  render(<InviteScreen route={{params: {joinedId: LINK}}} />);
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
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockLocale = 'en';
  mockOnyx = {};
  mockStored = {};
  mockInvites = {};
  mockKubasPreferences = undefined;
  mockUser = {uid: ME};
  mockIsOffline = false;
  mockAreJoinedOn = true;
  mockAreSharedOn = true;
  mockPreview.mockResolvedValue({
    kind: 'ok',
    type: 'joined',
    preview: PREVIEW,
  });
  mockJoin.mockResolvedValue({
    kind: 'ok',
    joinedID: LINK,
    sessionId: 'mine',
    isLive: true,
  });
  mockAccept.mockResolvedValue({
    kind: 'ok',
    joinedID: LINK,
    sessionId: 'mine',
    isLive: true,
  });
  mockDecline.mockResolvedValue({kind: 'ok'});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('joining by a code', () => {
  it("says who it is and how many, and what happens to one's own session", async () => {
    haveLive(session('mine'));
    await openCode();
    expect(textOf('shared-session-join-title')).toBe('Kuba');
    expect(screen.getByText('3 people')).toBeTruthy();
    // When the link was made says nothing about anybody's evening.
    expect(screen.queryByTestId('shared-session-join-live-line')).toBeNull();
    expect(textOf('joined-join-explain')).toBe(
      'You keep your own session. Friends see yours and theirs together.',
    );
    expect(screen.queryByTestId('joined-join-starts')).toBeNull();
    expect(screen.queryByTestId('joined-join-leave')).toBeNull();

    await press('joined-join-confirm');
    expect(mockJoin).toHaveBeenCalledWith(CODE, {leaveCurrent: false});
    expect(navigateToJoinedSession).toHaveBeenCalledWith('mine', true);
  });

  it('says that joining starts a session when none is running', async () => {
    mockStored = {old: session('old', {ongoing: false})};
    await openCode();
    expect(textOf('joined-join-starts')).toBe(
      "You don't have a session running, so joining starts one.",
    );
    await press('joined-join-confirm');
    expect(mockJoin).toHaveBeenCalledTimes(1);
  });

  it('names the one person there is', async () => {
    mockPreview.mockResolvedValue({
      kind: 'ok',
      type: 'joined',
      preview: {...PREVIEW, member_count: 1},
    });
    await openCode();
    expect(textOf('joined-join-explain')).toBe(
      "You keep your own session. Friends see yours and Kuba's together.",
    );
  });

  it('asks before leaving other people, and leaves them only then', async () => {
    haveLive(session('mine', {joined_id: OTHER_LINK}));
    link(OTHER_LINK, [JANA]);
    await openCode();
    expect(textOf('joined-join-leave')).toBe(
      "You'll leave Jana. Your session keeps every drink in it.",
    );
    expect(screen.queryByTestId('joined-join-confirm')).toBeNull();
    await press('joined-leave-current-confirm');
    expect(mockJoin).toHaveBeenCalledWith(CODE, {leaveCurrent: true});
  });

  it("doesn't ask when nobody else is in the link", async () => {
    haveLive(session('mine', {joined_id: OTHER_LINK}));
    link(OTHER_LINK, []);
    await openCode();
    expect(screen.queryByTestId('joined-join-leave')).toBeNull();
    await press('joined-join-confirm');
    expect(mockJoin).toHaveBeenCalledWith(CODE, {leaveCurrent: false});
  });

  it('asks once the server says there is somebody to leave', async () => {
    haveLive(session('mine', {joined_id: OTHER_LINK}));
    mockJoin.mockResolvedValueOnce({
      kind: 'leave_joined_required',
      currentJoinedID: OTHER_LINK,
      people: [],
    });
    await openCode();
    await press('joined-join-confirm');
    expect(textOf('joined-join-leave')).toBe(
      "You'll leave the people you're with now. Your session keeps every drink in it.",
    );
    expect(screen.queryByTestId('joined-join-error')).toBeNull();
    await press('joined-leave-current-confirm');
    expect(mockJoin).toHaveBeenLastCalledWith(CODE, {leaveCurrent: true});
  });

  it('joins once, however often it is tapped, and opens it once', async () => {
    haveLive(session('mine'));
    const {rerender} = await openCode();
    await press('joined-join-confirm');
    await press('joined-join-confirm');
    // The answer has put their session in the link the code is of.
    haveLive(session('mine', {joined_id: LINK}));
    link(LINK, [KUBA], {join_code: CODE});
    rerender(<CodeScreen route={{params: {code: CODE}}} />);
    await act(async () => {});
    expect(mockJoin).toHaveBeenCalledTimes(1);
    expect(mockOpenOwn).not.toHaveBeenCalled();
    expect(navigateToJoinedSession).toHaveBeenCalledTimes(1);
  });

  it('says that a shared session has to be left first, and sends nothing', async () => {
    haveLive(session('mine', {shared: true}));
    await openCode();
    expect(textOf('joined-join-error')).toBe(
      "You're in a shared session. Leave it first, then try again.",
    );
    await press('joined-join-confirm');
    expect(mockJoin).not.toHaveBeenCalled();
  });

  it('opens the own session for a code the user has joined with', async () => {
    haveLive(session('mine', {joined_id: LINK}));
    link(LINK, [KUBA], {join_code: CODE});
    mockOpenOwn.mockResolvedValue(true);
    await openCode();
    expect(mockOpenOwn).toHaveBeenCalledWith('mine');
    expect(navigateToJoinedSession).toHaveBeenCalledWith('mine', true);
    expect(mockJoin).not.toHaveBeenCalled();
  });

  it.each([
    ['full', "There's no room for one more."],
    ['unable', "You can't join them."],
    ['rate_limited', 'Too many tries. Wait a minute and try again.'],
    ['offline', "You're offline. Connect and try again."],
    ['still_saving', 'Your drinks are still saving. Try again in a moment.'],
    ['session_ended', 'Your session ended in the meantime. Try again.'],
    ['unknown', 'Something went wrong. Try again.'],
  ] as const)('has words for the refusal %s', async (kind, text) => {
    haveLive(session('mine'));
    mockJoin.mockResolvedValueOnce({kind});
    await openCode();
    await press('joined-join-confirm');
    expect(textOf('joined-join-error')).toBe(text);
  });

  it('says so when the code died in the meantime', async () => {
    haveLive(session('mine'));
    mockJoin.mockResolvedValueOnce({kind: 'not_found'});
    await openCode();
    await press('joined-join-confirm');
    expect(screen.queryByTestId('joined-join-confirm')).toBeNull();
    expect(
      screen.getByText(mockTranslate('en', 'sharedSessionJoin.notFoundTitle')),
    ).toBeTruthy();
  });

  it('takes no join offline and says why', async () => {
    haveLive(session('mine'));
    const {rerender} = await openCode();
    mockIsOffline = true;
    rerender(<CodeScreen route={{params: {code: CODE}}} />);
    expect(screen.getByTestId('joined-join-offline')).toBeTruthy();
    await press('joined-join-confirm');
    expect(mockJoin).not.toHaveBeenCalled();
  });

  it('shows somebody signed out who it is, and asks them to sign in', async () => {
    mockUser = null;
    await openCode();
    expect(textOf('shared-session-join-title')).toBe('Kuba');
    expect(
      screen.getByText(mockTranslate('en', 'sharedSessionJoin.signInToJoin')),
    ).toBeTruthy();
    expect(screen.queryByTestId('joined-join-confirm')).toBeNull();
  });

  it('leaves a shared session to the screen as it was', async () => {
    mockPreview.mockResolvedValue({
      kind: 'ok',
      type: 'shared',
      preview: {
        session_id: 'shared-1',
        start_time: NOW - HOUR,
        member_count: 2,
        host: {user_id: KUBA, profile: {display_name: 'Kuba', photo_url: ''}},
      } as unknown as SharedSessionPreview,
    });
    await openCode();
    expect(screen.getByTestId('shared-actions')).toBeTruthy();
    expect(screen.queryByTestId('joined-join-confirm')).toBeNull();
  });

  it("doesn't join a shared session while those are off", async () => {
    mockAreSharedOn = false;
    mockPreview.mockResolvedValue({
      kind: 'ok',
      type: 'shared',
      preview: {
        session_id: 'shared-1',
        start_time: NOW - HOUR,
        member_count: 2,
        host: {user_id: KUBA, profile: {display_name: 'Kuba', photo_url: ''}},
      } as unknown as SharedSessionPreview,
    });
    await openCode();
    expect(screen.queryByTestId('shared-actions')).toBeNull();
    expect(
      screen.getByText(
        mockTranslate('en', 'sharedSessionJoin.unavailableTitle'),
      ),
    ).toBeTruthy();
  });

  it('asks the server the old way with joined sessions off', async () => {
    mockAreJoinedOn = false;
    jest.mocked(getSharedSessionPreview).mockRejectedValue(new Error('404'));
    await openCode();
    expect(getSharedSessionPreview).toHaveBeenCalledWith(CODE);
    expect(mockPreview).not.toHaveBeenCalled();
  });
});

describe('an invite while people are out', () => {
  it('says whose session it will be seen with', async () => {
    mockInvites = {[LINK]: invite()};
    await openInvite();
    expect(textOf('joined-join-explain')).toBe(
      "You keep your own session. Friends see yours and Kuba's together.",
    );
  });

  it('joins with the session that is running', async () => {
    haveLive(session('mine'));
    mockInvites = {[LINK]: invite({name: 'Pivo'})};
    await openInvite();
    expect(textOf('shared-session-join-title')).toBe('Pivo');
    expect(screen.getByText('Kuba invited you to a session')).toBeTruthy();
    expect(screen.getByTestId('joined-join-explain')).toBeTruthy();
    expect(screen.queryByTestId('joined-evening-new')).toBeNull();
    await press('joined-join-confirm');
    expect(mockAccept).toHaveBeenCalledWith(LINK, {leaveCurrent: false});
    expect(navigateToJoinedSession).toHaveBeenCalledWith('mine', true);
  });

  it('asks which evening it was once it turns out that everybody has ended', async () => {
    mockStored = {that: evening('that', 5, 2)};
    mockInvites = {[LINK]: invite()};
    mockAccept.mockResolvedValueOnce({kind: 'session_ended'});
    await openInvite();
    expect(screen.getByTestId('joined-join-starts')).toBeTruthy();
    await press('joined-join-confirm');
    expect(mockAccept).toHaveBeenCalledWith(LINK, {leaveCurrent: false});
    expect(navigateToJoinedSession).not.toHaveBeenCalled();

    expect(screen.queryByTestId('joined-join-error')).toBeNull();
    expect(screen.queryByTestId('joined-join-starts')).toBeNull();
    expect(screen.getByTestId('joined-evening-that')).toBeChecked();
    expect(screen.getByTestId('joined-evening-new')).toBeTruthy();
    await press('joined-join-confirm');
    expect(mockAccept).toHaveBeenLastCalledWith(LINK, {
      sessionId: 'that',
      leaveCurrent: false,
    });
  });

  it('declines, and goes back', async () => {
    mockInvites = {[LINK]: invite()};
    await openInvite();
    await press('joined-invite-decline');
    expect(mockDecline).toHaveBeenCalledWith(LINK);
    expect(Navigation.goBack).toHaveBeenCalledWith(ROUTES.HOME);
  });

  it("says so when it couldn't be declined", async () => {
    mockInvites = {[LINK]: invite()};
    mockDecline.mockResolvedValue({kind: 'unknown'});
    await openInvite();
    await press('joined-invite-decline');
    expect(textOf('joined-invite-decline-error')).toBe(
      'Something went wrong. Try again.',
    );
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });
});

describe('an invite to an evening that is over', () => {
  it('offers the sessions from around then, the closest chosen', async () => {
    mockStored = {
      before: evening('before', 48, 45),
      that: evening('that', 27, 22),
      longAgo: evening('longAgo', 100, 98),
    };
    mockInvites = {[LINK]: pastInvite()};
    mockAccept.mockResolvedValue({
      kind: 'ok',
      joinedID: LINK,
      sessionId: 'that',
      isLive: false,
    });
    await openInvite();
    expect(screen.getByText('Which of these was it?')).toBeTruthy();
    const options = screen
      .getAllByTestId(/^joined-evening-/)
      .map(({props}) => (props as {testID: string}).testID);
    expect([...new Set(options)]).toEqual([
      'joined-evening-that',
      'joined-evening-before',
      'joined-evening-new',
    ]);
    expect(screen.getByTestId('joined-evening-that')).toBeChecked();

    await press('joined-join-confirm');
    expect(mockAccept).toHaveBeenCalledWith(LINK, {
      sessionId: 'that',
      leaveCurrent: false,
    });
    expect(Navigation.resetToHome).toHaveBeenCalled();
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.JOINED_SESSION.getRoute(LINK),
    );
  });

  it.each([
    ['by the hour of whoever sent it', 8, 3, 'Friday night', 'Dec 25'],
    [
      "by midnight when it isn't known",
      undefined,
      3,
      'Saturday morning',
      'Dec 26',
    ],
    ['by the date for one entered afterwards', 8, 0, 'Saturday', 'Dec 26'],
  ])(
    'names the evening and its day %s',
    async (_name, hour, length, name, day) => {
      mockOnyx[ONYXKEYS.CONFIG] = {feature_flags: {DAY_BOUNDARY: true}};
      mockKubasPreferences = {day_start_hour: hour};
      // Saturday 07:00 in Prague
      const start = Date.UTC(2026, 11, 26, 6);
      mockInvites = {
        [LINK]: pastInvite({
          start_time: start,
          end_time: start + length * HOUR,
        }),
      };
      await openInvite();
      expect(textOf('shared-session-join-title')).toBe(name);
      expect(screen.getByText(day)).toBeTruthy();
    },
  );

  it('adds the evening with the same times, and opens it for its drinks', async () => {
    mockStored = {that: evening('that', 27, 22)};
    mockInvites = {[LINK]: pastInvite()};
    const added = evening('added', 26, 21);
    mockAccept.mockResolvedValue({
      kind: 'ok',
      joinedID: LINK,
      sessionId: 'added',
      isLive: false,
      sessionToEdit: added,
    });
    await openInvite();
    await press('joined-evening-new');
    expect(screen.getByTestId('joined-evening-new')).toBeChecked();
    await press('joined-join-confirm');
    expect(mockAccept).toHaveBeenCalledWith(LINK, {
      evening: {
        start_time: NOW - 26 * HOUR,
        end_time: NOW - 21 * HOUR,
        timezone: 'Europe/Prague',
      },
      leaveCurrent: false,
    });
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('added', added);
  });

  it('marks a private session, and has another one chosen', async () => {
    mockStored = {
      that: {...evening('that', 27, 22), visibility: 'private'},
      before: evening('before', 48, 45),
    };
    mockInvites = {[LINK]: pastInvite()};
    await openInvite();
    // The same for the eye and for a screen reader.
    const marked = / · 0 units · Only you$/;
    expect(screen.getAllByText(marked)).toHaveLength(1);
    expect(screen.getAllByLabelText(marked)).toHaveLength(1);
    expect(screen.getByLabelText(marked)).toHaveProp(
      'testID',
      'joined-evening-that',
    );

    // Still the first in the list, as the closest.
    const options = screen
      .getAllByTestId(/^joined-evening-/)
      .map(({props}) => (props as {testID: string}).testID);
    expect(options[0]).toBe('joined-evening-that');
    expect(screen.getByTestId('joined-evening-before')).toBeChecked();
    await press('joined-evening-that');
    expect(screen.getByTestId('joined-evening-that')).toBeChecked();
  });

  it('has a private session chosen when there is no other', async () => {
    mockStored = {that: {...evening('that', 27, 22), visibility: 'private'}};
    mockInvites = {[LINK]: pastInvite()};
    await openInvite();
    expect(screen.getByTestId('joined-evening-that')).toBeChecked();
  });

  it('only offers that when the user logged nothing around then', async () => {
    mockInvites = {[LINK]: pastInvite()};
    await openInvite();
    expect(screen.getByTestId('joined-evening-none')).toBeTruthy();
    expect(screen.queryByTestId('joined-evening-new')).toBeNull();
    expect(screen.getByText('Add this evening')).toBeTruthy();
  });

  it('offers to join instead when somebody is out after all', async () => {
    mockInvites = {[LINK]: pastInvite()};
    mockAccept.mockResolvedValueOnce({kind: 'joined_still_live'});
    await openInvite();
    await press('joined-join-confirm');
    expect(textOf('joined-join-error')).toBe(
      "Someone is still out, so the evening can't be added yet. Join them now instead.",
    );
    expect(screen.getByTestId('joined-join-starts')).toBeTruthy();
    await press('joined-join-confirm');
    expect(mockAccept).toHaveBeenLastCalledWith(LINK, {leaveCurrent: false});
  });

  it('is what an unanswered invite from the evening turns into', async () => {
    mockStored = {that: evening('that', 27, 22)};
    mockInvites = {
      [LINK]: invite({
        invited_at: NOW - 25 * HOUR,
        start_time: NOW - 26 * HOUR,
      }),
    };
    await openInvite();
    expect(screen.getByTestId('joined-evening-that')).toBeChecked();
  });

  it('asks before the chosen session leaves other people', async () => {
    mockStored = {
      that: {...evening('that', 27, 22), joined_id: OTHER_LINK},
    };
    link(OTHER_LINK, [KUBA, JANA]);
    mockInvites = {[LINK]: pastInvite()};
    await openInvite();
    expect(textOf('joined-join-leave')).toBe(
      "You'll leave Kuba and Jana. Your session keeps every drink in it.",
    );
    await press('joined-leave-current-confirm');
    expect(mockAccept).toHaveBeenCalledWith(LINK, {
      sessionId: 'that',
      leaveCurrent: true,
    });
  });

  it('says it when the sessions are too far apart', async () => {
    mockStored = {that: evening('that', 27, 22)};
    mockInvites = {[LINK]: pastInvite()};
    mockAccept.mockResolvedValueOnce({kind: 'too_far_apart'});
    await openInvite();
    await press('joined-join-confirm');
    expect(textOf('joined-join-error')).toBe(
      "These sessions are more than a day apart, so they can't be joined.",
    );
    // Another answer is another question.
    await press('joined-evening-new');
    expect(screen.queryByTestId('joined-join-error')).toBeNull();
  });
});

describe('an invite there is nothing to answer about', () => {
  it('says so once it has run out', async () => {
    mockInvites = {[LINK]: invite({invited_at: NOW - 8 * 24 * HOUR})};
    await openInvite();
    expect(screen.getByTestId('joined-invite-gone')).toBeTruthy();
    expect(screen.queryByTestId('joined-join-confirm')).toBeNull();
  });

  it('says so when it was taken back while the screen was open', async () => {
    mockInvites = {[LINK]: invite()};
    mockAccept.mockResolvedValueOnce({kind: 'not_found'});
    await openInvite();
    await press('joined-join-confirm');
    expect(screen.getByTestId('joined-invite-gone')).toBeTruthy();
  });

  it('shows the way in to somebody who has joined already', async () => {
    mockStored = {that: session('that', {ongoing: false, joined_id: LINK})};
    await openInvite();
    await press('joined-invite-open');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.JOINED_SESSION.getRoute(LINK),
    );
  });

  it('waits while the app is still loading', async () => {
    mockOnyx[ONYXKEYS.IS_LOADING_APP] = true;
    await openInvite();
    expect(screen.getByTestId('joined-invite-loading')).toBeTruthy();
  });

  it("isn't there with joined sessions off", async () => {
    mockAreJoinedOn = false;
    mockInvites = {[LINK]: invite()};
    await openInvite();
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });
});
