/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and fixture keys are dictated from outside */

/**
 * What the join-by-code or link screen says about the shared session the user
 * is in (Sessions v2 W6b). Only the network and Onyx stand in: the screen finds
 * the session, words the line and joins with its own code, and the user's
 * copies have the shape the server sends.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import JoinSharedSessionScreen from '@screens/SharedSession/JoinSharedSessionScreen';
import {joinAndOpenSharedSession} from '@userActions/SharedSessionJoin';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SharedSession,
  SharedSessionPreview,
} from '@src/types/onyx';
import serverSessionCopy from '../../utils/serverSessionCopy';

const ME = 'me';
const SAM = 'sam';
const KIM = 'kim';
const CODE = 'P5KEXN';
const START = 1_800_000_000_000;

let mockOnyx: Record<string, unknown> = {};
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: (key: string) => [mockOnyx[key], {status: 'loaded'}],
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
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
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
let mockStored: Record<string, DrinkingSession> | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: {sam: true}}),
}));
jest.mock('@hooks/useOpenSessionWhenMember', () => ({
  __esModule: true,
  default: () => false,
}));
let mockPreview: SharedSessionPreview | undefined;
jest.mock('@hooks/useSharedSessionPreview', () => ({
  __esModule: true,
  default: () => ({preview: mockPreview, isOffline: false, retry: jest.fn()}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/FriendInvite', () => ({
  __esModule: true,
  clearPendingInvite: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  getCurrentSharedSessionId: (error?: {current_session_id?: string}) =>
    error?.current_session_id,
}));
jest.mock('@userActions/SessionJoin', () => ({
  __esModule: true,
  navigateToJoinedSession: jest.fn(),
  openJoinedSession: jest.fn(),
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  __esModule: true,
  joinAndOpenSharedSession: jest.fn(),
  getJoinErrorKind: () => 'conflict',
}));

type WithChildren = {children?: React.ReactNode; testID?: string};
type NativeStandIns = {
  View: React.ComponentType<WithChildren>;
  Text: React.ComponentType<WithChildren & {onPress?: () => void}>;
};
jest.mock('@components/SessionJoin/JoinSessionLayout', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      footer,
    }: {
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      <View>
        {children}
        {footer}
      </View>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID?: string;
    }) => (
      <Text onPress={onPress} testID={testID}>
        {text}
      </Text>
    ),
  };
});
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<NativeStandIns>('react-native').Text,
}));
jest.mock('@components/SessionJoin/JoinSessionHeader', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/JoinSessionPanel', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/InviteAppDownloadButtons', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));

const mockJoin = jest.mocked(joinAndOpenSharedSession);

/** A live session of `host`'s with the user in it, where only they invite. */
function sessionOf(host: string, startTime: number): SharedSession {
  return {
    schema_version: 2,
    start_time: startTime,
    end_time: startTime,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: host,
    members_can_invite: false,
    members: {
      [host]: {role: 'admin', status: 'active', joined_at: 1},
      [ME]: {role: 'member', status: 'active', joined_at: 2},
    },
    member_profiles: {
      [SAM]: {display_name: 'Sam', photo_url: ''},
      [KIM]: {display_name: 'Kim', photo_url: ''},
    },
  } as unknown as SharedSession;
}

const sams = sessionOf(SAM, START);
const kims = sessionOf(KIM, START - 1000);

/** Puts the user in these sessions; `documents` are the ones held here. */
function beIn(
  sessions: Record<string, SharedSession>,
  documents: string[] = Object.keys(sessions),
) {
  mockStored = Object.fromEntries(
    Object.entries(sessions).map(([id, shared]) => [
      id,
      serverSessionCopy(id, shared, ME),
    ]),
  );
  mockOnyx = {
    [ONYXKEYS.COLLECTION.SHARED_SESSION]: Object.fromEntries(
      documents.map(id => [
        `${ONYXKEYS.COLLECTION.SHARED_SESSION}${id}`,
        sessions[id],
      ]),
    ),
  };
}

type Props = React.ComponentProps<typeof JoinSharedSessionScreen>;
const joinScreen = () => (
  <JoinSharedSessionScreen
    route={{params: {code: CODE}} as Props['route']}
    navigation={{} as Props['navigation']}
  />
);

const line = () => screen.queryByTestId('shared-session-join-leave');
const button = () => screen.getByTestId('shared-session-join-button');
const tapJoin = () =>
  act(async () => {
    fireEvent.press(button());
    await Promise.resolve();
  });
const lastLeft = () => mockJoin.mock.lastCall?.[1]?.leaveSessionId;

const KIMS_LINE = 'sharedSessionAdmin.leaveCurrent:{"displayName":"Kim"}';

beforeEach(() => {
  jest.clearAllMocks();
  mockOnyx = {};
  mockStored = undefined;
  // It never answers unless a test says so: the join is on its way.
  mockJoin.mockReturnValue(new Promise(() => {}));
  mockPreview = {
    start_time: START,
    member_count: 2,
    host: {userID: SAM, profile: {display_name: 'Sam', photo_url: ''}},
  };
});

describe("a member who opens their own session's link, and has no code", () => {
  it.each([
    ['with the document', ['sams']],
    ['without it', []],
  ])('is not told that they leave it, %s', async (_name, documents) => {
    beIn({sams}, documents);
    render(joinScreen());
    expect(line()).toBeNull();
    expect(button()).toHaveTextContent('sharedSessionJoin.join');

    await tapJoin();
    expect(lastLeft()).toBeUndefined();
  });
});

describe('someone in another session', () => {
  it('is told which one they leave, and leaves that one', async () => {
    beIn({kims});
    render(joinScreen());
    expect(line()).toHaveTextContent(KIMS_LINE);
    expect(button()).toHaveTextContent('sharedSessionAdmin.leaveAndJoin');

    await tapJoin();
    expect(lastLeft()).toBe('kims');
  });

  it('reads nothing about the new one once it has arrived', async () => {
    beIn({kims});
    render(joinScreen());
    await tapJoin();

    // Their copy can come first, the document after it.
    beIn({sams}, []);
    screen.rerender(joinScreen());
    expect(line()).toBeNull();
    beIn({sams});
    screen.rerender(joinScreen());
    expect(line()).toBeNull();
  });

  it('is asked after the server names one this device missed', async () => {
    mockJoin.mockRejectedValueOnce({current_session_id: 'kims'});
    render(joinScreen());
    expect(line()).toBeNull();

    await tapJoin();
    expect(lastLeft()).toBeUndefined();
    expect(line()).toHaveTextContent('sharedSessionAdmin.leaveCurrentUnknown');

    await tapJoin();
    expect(lastLeft()).toBe('kims');
  });

  it('is asked that way too when both started at the same moment', async () => {
    beIn({kims: {...kims, start_time: START}}, []);
    mockJoin.mockRejectedValueOnce({current_session_id: 'kims'});
    render(joinScreen());
    await tapJoin();
    expect(line()).toHaveTextContent('sharedSessionAdmin.leaveCurrentUnknown');

    await tapJoin();
    expect(lastLeft()).toBe('kims');
  });
});
