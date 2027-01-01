/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The invite screen and the join-by-code or link screen put their two buttons
 * in the layout's footer while there is something to answer, and only then: a
 * closed invite, a dead code or a session that is opening has no buttons.
 * Above them, the photo wears the crown only when it is the host's.
 */
import React from 'react';
import {render, screen, within} from '@testing-library/react-native';
import type {UseSharedSessionJoinResult} from '@hooks/useSharedSessionJoin';
import AcceptSessionInviteScreen from '@screens/SharedSession/AcceptSessionInviteScreen';
import JoinSharedSessionScreen from '@screens/SharedSession/JoinSharedSessionScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SharedSessionPreview} from '@src/types/onyx';

let mockOnyx: Record<string, unknown> = {};
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: (key: string) => [mockOnyx[key], {status: 'loaded'}],
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockOnyx.userDataList,
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: () => ({pendingIDs: new Set(), retry: jest.fn()}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
let mockInvites: Record<string, unknown> | undefined;
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({session_invites: mockInvites}),
}));
let mockIsOpening = false;
jest.mock('@hooks/useOpenSessionWhenMember', () => ({
  __esModule: true,
  default: () => mockIsOpening,
}));
let mockErrorKind: UseSharedSessionJoinResult['errorKind'];
jest.mock('@hooks/useSharedSessionJoin', () => ({
  __esModule: true,
  default: () => ({isJoining: false, errorKind: mockErrorKind}),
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
jest.mock('@userActions/SharedSession', () => ({__esModule: true}));
jest.mock('@userActions/SessionJoin', () => ({__esModule: true}));
jest.mock('@userActions/SharedSessionJoin', () => ({__esModule: true}));

jest.mock('@components/SessionJoin/JoinSessionLayout', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      footer,
    }: {
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      <>
        <View testID="body">{children}</View>
        {footer ? <View testID="footer">{footer}</View> : null}
      </>
    ),
  };
});
jest.mock('@components/SharedSession/JoinSessionActions', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<{testID?: string}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({secondaryTestID}: {secondaryTestID: string}) => (
      <View testID={secondaryTestID} />
    ),
  };
});
let mockHeaderIsHost: boolean | undefined;
jest.mock('@components/SessionJoin/JoinSessionHeader', () => ({
  __esModule: true,
  default: ({isHost}: {isHost: boolean}) => {
    mockHeaderIsHost = isHost;
    return null;
  },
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
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => ({
  __esModule: true,
  default: () => null,
}));

const SESSION_ID = '-P9OgiC3vYhWKukjijY7';

function renderInvite() {
  type Props = React.ComponentProps<typeof AcceptSessionInviteScreen>;
  const route = {params: {sessionId: SESSION_ID}} as Props['route'];
  render(
    <AcceptSessionInviteScreen
      route={route}
      navigation={{} as Props['navigation']}
    />,
  );
}

function renderJoin() {
  type Props = React.ComponentProps<typeof JoinSharedSessionScreen>;
  const route = {params: {code: 'P5KEXN'}} as Props['route'];
  render(
    <JoinSharedSessionScreen
      route={route}
      navigation={{} as Props['navigation']}
    />,
  );
}

beforeEach(() => {
  mockOnyx = {};
  mockHeaderIsHost = undefined;
  mockIsOpening = false;
  mockErrorKind = undefined;
  mockInvites = {
    [SESSION_ID]: {session_id: SESSION_ID, invited_by: 'kuba', invited_at: 1},
  };
  mockPreview = {
    name: 'Pivo u Kuby',
    start_time: 1,
    member_count: 2,
    host: {userID: 'kuba', profile: {display_name: 'Kuba', photo_url: ''}},
  };
});

describe.each([
  ['the invite screen', renderInvite, 'shared-session-invite-decline'],
  ['the join screen', renderJoin, 'shared-session-join-cancel'],
])('%s', (_name, renderScreen, secondaryTestID) => {
  it('has its buttons in the footer', () => {
    renderScreen();
    expect(
      within(screen.getByTestId('footer')).getByTestId(secondaryTestID),
    ).toBeTruthy();
  });

  it('has none once the session is gone', () => {
    mockErrorKind = 'not_found';
    renderScreen();
    expect(screen.getByTestId('body')).toBeTruthy();
    expect(screen.queryByTestId('footer')).toBeNull();
  });

  it('has none while the session opens by itself', () => {
    mockIsOpening = true;
    renderScreen();
    expect(screen.getByTestId('shared-session-join-opening')).toBeTruthy();
    expect(screen.queryByTestId('footer')).toBeNull();
  });
});

it('shows no buttons for an invite that was already answered', () => {
  mockInvites = undefined;
  renderInvite();
  expect(screen.getByTestId('shared-session-invite-gone')).toBeTruthy();
  expect(screen.queryByTestId('footer')).toBeNull();
});

it('shows no buttons until the session behind the code has loaded', () => {
  mockPreview = undefined;
  renderJoin();
  expect(screen.getByTestId('body')).toBeTruthy();
  expect(screen.queryByTestId('footer')).toBeNull();
});

describe('whose photo wears the crown', () => {
  const inviteFrom = (inviterID: string) => {
    mockOnyx = {
      [ONYXKEYS.USER_DATA_LIST]: {
        [inviterID]: {profile: {display_name: 'Someone', photo_url: ''}},
      },
    };
    mockInvites = {
      [SESSION_ID]: {
        session_id: SESSION_ID,
        invited_by: inviterID,
        host_uid: 'kuba',
        invited_at: 1,
      },
    };
  };

  it('is the host’s, who the code’s preview shows', () => {
    renderJoin();
    expect(mockHeaderIsHost).toBe(true);
  });

  it('is the inviter’s when they host the session', () => {
    inviteFrom('kuba');
    renderInvite();
    expect(mockHeaderIsHost).toBe(true);
  });

  it('is nobody’s when a guest sent the invite', () => {
    inviteFrom('jana');
    renderInvite();
    expect(mockHeaderIsHost).toBe(false);
  });
});
