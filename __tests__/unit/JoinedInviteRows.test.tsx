/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * Invites to join sessions on Home's card, among the ones to shared sessions,
 * and under "Waiting for you" (docs/joined-sessions.md, 4.4). The real actions
 * on real Onyx; only the server stands in.
 */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import SessionInvitesCard from '@components/SessionInvitesCard';
import useWaitingNotifications from '@hooks/useWaitingNotifications';
import Navigation from '@libs/Navigation/Navigation';
import {NOTIFICATION_DEFINITIONS} from '@libs/NotificationCenter/definitions';
import {declineJoinedInvite} from '@userActions/JoinedSession';
import type {JoinedSessionResult} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {JoinedInvite} from '@src/types/onyx';

const ME = 'me';
const DAY = 24 * 60 * 60 * 1000;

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
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
let mockAreJoinedOn = true;
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreJoinedOn,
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
jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUserProfiles: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@userActions/Friends', () => ({__esModule: true}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  getSharedSessionErrorKind: jest.fn(),
  respondToSessionInvite: jest.fn(),
}));
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  declineJoinedInvite: jest.fn(),
}));
// The real ones animate on the native side, which isn't here.
type MockPressableProps = {
  children?: ReactNode;
  text?: string;
  onPress?: () => void;
  testID?: string;
};
function mockPressable({children, text, onPress, testID}: MockPressableProps) {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ElementType;
    Text: React.ElementType;
  }>('react-native');
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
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
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/StackedAvatars', () => ({
  __esModule: true,
  default: () => null,
}));

const mockDecline = jest.mocked(declineJoinedInvite);

const settle = () =>
  act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 20);
    });
  });

function joinedInvite(overrides: Partial<JoinedInvite> = {}): JoinedInvite {
  return {
    joined_id: 'link',
    invited_by: 'kuba',
    invited_at: Date.now() - 1000,
    name: 'Pivo',
    start_time: Date.now() - 2000,
    ongoing: true,
    ...overrides,
  };
}

async function have(me: Record<string, unknown>) {
  await Onyx.multiSet({
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {profile: {display_name: 'Me', photo_url: ''}, ...me},
      kuba: {profile: {display_name: 'Kuba', photo_url: ''}},
      jana: {profile: {display_name: 'Jana', photo_url: ''}},
    },
  });
  await settle();
}

const rowIDs = () =>
  screen
    .getAllByTestId(/-invite-name-/)
    .map(({props}) => (props as {testID: string}).testID);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockAreJoinedOn = true;
  await Onyx.clear();
});

describe("Home's card", () => {
  it('has a row for an invite, which opens the screen that answers it', async () => {
    await have({joined_invites: {link: joinedInvite()}});
    render(<SessionInvitesCard />);
    await settle();
    expect(screen.getByTestId('joined-invite-link')).toBeTruthy();
    expect(screen.getByText('Pivo')).toBeTruthy();
    // Taps right after the rows moved are dropped (`useSteadyPress`).
    await act(async () => {
      await new Promise<void>(resolve => {
        setTimeout(resolve, 700);
      });
    });
    fireEvent.press(screen.getByTestId('joined-invite-accept-link'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.JOINED_SESSION_INVITE_ACCEPT.getRoute('link'),
    );
  });

  it('lists both kinds together, newest first', async () => {
    const now = Date.now();
    await have({
      session_invites: {
        old: {session_id: 'old', invited_by: 'jana', invited_at: now - 3000},
        new: {session_id: 'new', invited_by: 'jana', invited_at: now - 1000},
      },
      joined_invites: {link: joinedInvite({invited_at: now - 2000})},
    });
    render(<SessionInvitesCard />);
    await settle();
    fireEvent.press(screen.getByTestId('session-invites-card-toggle'));
    expect(rowIDs()).toEqual([
      'session-invite-name-new',
      'joined-invite-name-link',
      'session-invite-name-old',
    ]);
  });

  it('has none that ran out, and none with joined sessions off', async () => {
    await have({
      joined_invites: {link: joinedInvite({invited_at: Date.now() - 8 * DAY})},
    });
    const {rerender} = render(<SessionInvitesCard />);
    await settle();
    expect(screen.queryByTestId('session-invites-card')).toBeNull();

    mockAreJoinedOn = false;
    await have({joined_invites: {link: joinedInvite()}});
    rerender(<SessionInvitesCard />);
    expect(screen.queryByTestId('session-invites-card')).toBeNull();
  });
});

describe('without a name', () => {
  // Saturday 07:00 in Prague, sent the same day
  const START = Date.UTC(2026, 11, 12, 6);
  const early = (invite: Partial<JoinedInvite> = {}) => ({
    joined_invites: {
      link: joinedInvite({
        name: undefined,
        start_time: START,
        timezone: 'Europe/Prague',
        ...invite,
      }),
    },
  });
  const haveDaysFrom = (hour: number) =>
    Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}},
      [ONYXKEYS.USER_DATA_LIST]: {
        [ME]: {preferences: {day_start_hour: 0}, ...early()},
        kuba: {
          profile: {display_name: 'Kuba', photo_url: ''},
          preferences: {day_start_hour: hour},
        },
      },
    } as unknown as Parameters<typeof Onyx.multiSet>[0]);

  it('goes by the hour of the friend who sent it, in both places', async () => {
    await haveDaysFrom(8);
    await settle();
    render(<SessionInvitesCard />);
    await settle();
    expect(screen.getByText('Friday night')).toBeTruthy();
    const {result} = renderHook(() => useWaitingNotifications());
    await settle();
    expect(result.current[0].text).toBe('Invited you to Friday night');
  });

  it("goes by midnight when their hour isn't known", async () => {
    await Onyx.merge(ONYXKEYS.CONFIG, {feature_flags: {DAY_BOUNDARY: true}});
    await have(early());
    render(<SessionInvitesCard />);
    await settle();
    expect(screen.getByText('Saturday morning')).toBeTruthy();
  });
});

describe('waiting for you', () => {
  const show = async () => {
    const {result} = renderHook(() => useWaitingNotifications());
    await settle();
    return result;
  };

  it('has a row for an invite, under the key the server gives its record', async () => {
    await have({joined_invites: {link: joinedInvite()}});
    const {current} = await show();
    expect(current).toHaveLength(1);
    expect(current[0]).toMatchObject({
      key: 'joined_invite:link',
      actorID: 'kuba',
      text: 'Invited you to Pivo',
      route: ROUTES.JOINED_SESSION_INVITE_ACCEPT.getRoute('link'),
    });
    expect(
      NOTIFICATION_DEFINITIONS[CONST.NOTIFICATIONS.TYPE.JOINED_INVITE],
    ).toMatchObject({isWaiting: true, flag: 'JOINED_SESSIONS'});
  });

  it('declines at once, and brings the invite back when that is refused', async () => {
    let answer: (result: JoinedSessionResult) => void = () => {};
    mockDecline.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await have({joined_invites: {link: joinedInvite()}});
    const result = await show();
    act(() => result.current[0].decline.onPress());
    await settle();
    expect(mockDecline).toHaveBeenCalledWith('link');
    expect(result.current).toEqual([]);

    answer({kind: 'unknown'});
    await settle();
    expect(Object.keys(result.current[0].errors ?? {})).toHaveLength(1);
    act(() => result.current[0].onDismissErrors?.());
    expect(result.current[0].errors).toBeUndefined();
  });

  it('stays away when it was answered elsewhere already', async () => {
    mockDecline.mockResolvedValue({kind: 'not_found'});
    await have({joined_invites: {link: joinedInvite()}});
    const result = await show();
    act(() => result.current[0].decline.onPress());
    await settle();
    expect(result.current).toEqual([]);
  });

  it('has none with joined sessions off', async () => {
    mockAreJoinedOn = false;
    await have({joined_invites: {link: joinedInvite()}});
    expect((await show()).current).toEqual([]);
  });
});
