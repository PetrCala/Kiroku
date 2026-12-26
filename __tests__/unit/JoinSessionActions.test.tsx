/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The two buttons of the invite screen and of the join-by-code or link
 * screen: Join on top, then Cancel or Decline, and whatever stops a join said
 * in a line right above them.
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import JoinSessionActions from '@components/SharedSession/JoinSessionActions';
import type {UseSharedSessionJoinResult} from '@hooks/useSharedSessionJoin';

let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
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

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

type ButtonStandInProps = {
  text: string;
  onPress: () => void;
  testID?: string;
  isDisabled?: boolean;
  isLoading?: boolean;
};

jest.mock('@components/Button', () => {
  const {TouchableOpacity, Text} = jest.requireActual<{
    TouchableOpacity: React.ComponentType<{
      accessibilityRole?: string;
      onPress?: () => void;
      testID?: string;
      disabled?: boolean;
      children?: React.ReactNode;
    }>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress, testID, isDisabled}: ButtonStandInProps) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        disabled={isDisabled}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});

function flow(
  extra: Partial<UseSharedSessionJoinResult> = {},
): UseSharedSessionJoinResult {
  return {
    ownSessionOffer: undefined,
    ownSessionMode: 'keep',
    setOwnSessionMode: jest.fn(),
    leaveNotice: undefined,
    shouldConfirmFriendship: false,
    isJoining: false,
    errorKind: undefined,
    didRefuseMove: false,
    join: jest.fn(),
    ...extra,
  };
}

type RenderOptions = {
  joinFlow?: UseSharedSessionJoinResult;
  hostName?: string;
  onSecondaryPress?: () => void;
  secondaryErrorMessage?: string;
};

function renderActions({
  joinFlow = flow(),
  hostName = 'Kuba',
  onSecondaryPress = jest.fn(),
  secondaryErrorMessage,
}: RenderOptions = {}) {
  return render(
    <JoinSessionActions
      flow={joinFlow}
      hostName={hostName}
      secondaryText="Decline"
      onSecondaryPress={onSecondaryPress}
      secondaryTestID="shared-session-invite-decline"
      secondaryErrorMessage={secondaryErrorMessage}
    />,
  );
}

const OFFLINE = 'common.thisFeatureRequiresInternet';

/** The messages and buttons on screen, from top to bottom. */
function order(): string[] {
  const ids = screen
    .getAllByTestId(/^shared-session-/)
    .map(node => (node.props as {testID: string}).testID);
  return [...new Set(ids)];
}

beforeEach(() => {
  mockIsOffline = false;
});

describe('JoinSessionActions', () => {
  it('puts Join on top and the other choice under it, each doing its own thing', () => {
    const joinFlow = flow();
    const onSecondaryPress = jest.fn();
    renderActions({joinFlow, onSecondaryPress});

    const buttons = screen.getAllByRole('button');
    expect(
      buttons.map(button => (button.props as {testID?: string}).testID),
    ).toEqual(['shared-session-join-button', 'shared-session-invite-decline']);
    expect(screen.getByText('sharedSessionJoin.join')).toBeTruthy();

    fireEvent.press(screen.getByTestId('shared-session-join-button'));
    expect(joinFlow.join).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByTestId('shared-session-invite-decline'));
    expect(onSecondaryPress).toHaveBeenCalledTimes(1);
  });

  it('says what joining adds when it makes the user friends with the host', () => {
    const {unmount} = renderActions({
      joinFlow: flow({shouldConfirmFriendship: true}),
    });
    expect(
      screen.getByText('sharedSessionJoin.joinAndAdd:{"displayName":"Kuba"}'),
    ).toBeTruthy();
    unmount();

    render(
      <JoinSessionActions
        flow={flow({shouldConfirmFriendship: true})}
        hostName={undefined}
        secondaryText="Cancel"
        onSecondaryPress={jest.fn()}
        secondaryTestID="shared-session-join-cancel"
      />,
    );
    expect(screen.getByText('sharedSessionJoin.joinAndAddHost')).toBeTruthy();
  });

  it('keeps the friendship on the button when joining does both', () => {
    renderActions({
      joinFlow: flow({
        shouldConfirmFriendship: true,
        leaveNotice: "You'll leave Sam's session.",
      }),
    });
    expect(
      screen.getByText('sharedSessionJoin.joinAndAdd:{"displayName":"Kuba"}'),
    ).toBeTruthy();
    expect(screen.getByTestId('shared-session-join-leave')).toBeTruthy();
  });

  it('says which session joining leaves, above everything else', () => {
    const {unmount} = renderActions();
    expect(screen.queryByTestId('shared-session-join-leave')).toBeNull();
    unmount();

    renderActions({
      joinFlow: flow({
        leaveNotice: "You'll leave Sam's session.",
        errorKind: 'still_saving',
      }),
    });
    expect(screen.getByTestId('shared-session-join-leave').props.children).toBe(
      "You'll leave Sam's session.",
    );
    expect(screen.getByText('sharedSessionAdmin.leaveAndJoin')).toBeTruthy();
    expect(order()).toEqual([
      'shared-session-join-leave',
      'shared-session-join-error',
      'shared-session-join-button',
      'shared-session-invite-decline',
    ]);
  });

  it('greys out Join offline and says why, above the buttons', () => {
    mockIsOffline = true;
    renderActions();
    expect(
      screen.getByTestId('shared-session-join-button').props.accessibilityState,
    ).toMatchObject({disabled: true});
    expect(
      screen.getByTestId('shared-session-join-offline').props.children,
    ).toBe(OFFLINE);
    expect(order()).toEqual([
      'shared-session-join-offline',
      'shared-session-join-button',
      'shared-session-invite-decline',
    ]);
  });

  it('says it once when an error already says the user is offline', () => {
    mockIsOffline = true;
    renderActions({joinFlow: flow({errorKind: 'offline'})});
    expect(screen.getAllByText(OFFLINE)).toHaveLength(1);
    expect(screen.getByTestId('shared-session-join-error')).toBeTruthy();
    expect(screen.queryByTestId('shared-session-join-offline')).toBeNull();
  });

  it('asks to leave joined sessions first, and says nothing of sharing', () => {
    renderActions({joinFlow: flow({errorKind: 'leave_joined_required'})});
    expect(screen.getByTestId('shared-session-join-error').props.children).toBe(
      'joinedSession.error.leaveJoined',
    );
  });

  it("shows why a join or a decline didn't go through", () => {
    const {unmount} = renderActions({
      joinFlow: flow({errorKind: 'conflict'}),
    });
    expect(screen.getByTestId('shared-session-join-error').props.children).toBe(
      'sharedSessionJoin.error.conflict',
    );
    unmount();

    renderActions({
      joinFlow: flow({didRefuseMove: true, errorKind: 'conflict'}),
      secondaryErrorMessage: 'sharedSessionJoin.error.generic',
    });
    expect(screen.getByTestId('shared-session-join-error').props.children).toBe(
      'sharedSessionJoin.error.moveRefused',
    );
    expect(
      screen.getByTestId('shared-session-invite-decline-error').props.children,
    ).toBe('sharedSessionJoin.error.generic');
    expect(order()).toEqual([
      'shared-session-join-error',
      'shared-session-invite-decline-error',
      'shared-session-join-button',
      'shared-session-invite-decline',
    ]);
  });

  it('holds the other choice while the join is on its way', () => {
    renderActions({joinFlow: flow({isJoining: true})});
    expect(
      screen.getByTestId('shared-session-invite-decline').props
        .accessibilityState,
    ).toMatchObject({disabled: true});
  });
});
