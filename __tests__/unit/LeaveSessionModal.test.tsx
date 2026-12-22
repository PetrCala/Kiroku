/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The question before the user leaves a shared session (Sessions v2 W6b): what
 * happens to their drinks, who takes over when they are the host (whoever has
 * been there the longest, unless they pick someone else), and that the session
 * ends when nobody is left.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import LeaveSessionModal from '@components/SharedSession/LeaveSessionModal';
import {leaveSession} from '@userActions/SessionLeave';
import type {SessionMember, SharedSession} from '@src/types/onyx';

jest.mock('@userActions/SessionLeave', () => ({leaveSession: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
type ConfirmProps = {prompt: React.ReactNode; onConfirm: () => void};
let mockConfirm: ConfirmProps | undefined;
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ConfirmProps) => {
    mockConfirm = props;
    return props.prompt;
  },
}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Pressable', () => {
  // A plain host view, so the test reads the props the row was given.
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, PressableWithFeedback: Text};
});
jest.mock('@components/SelectCircle', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/SessionMemberAvatar', () => ({
  __esModule: true,
  default: () => null,
}));

const SESSION_ID = '-Nshared';
const onClose = jest.fn();

function shared(members: Record<string, Partial<SessionMember>>) {
  return {
    ongoing: true,
    admin_uid: 'host',
    members: {
      host: {role: 'admin', status: 'active', joined_at: 5},
      ...members,
    },
    member_profiles: {
      sam: {display_name: 'Sam', photo_url: ''},
      kim: {display_name: 'Kim', photo_url: ''},
    },
  } as unknown as SharedSession;
}

const sam: Partial<SessionMember> = {
  role: 'member',
  status: 'active',
  joined_at: 2,
};
const kim: Partial<SessionMember> = {...sam, joined_at: 1};

function modal(sharedSession: SharedSession, userID: string) {
  return (
    <LeaveSessionModal
      sessionId={SESSION_ID}
      sharedSession={sharedSession}
      userID={userID}
      isVisible
      onClose={onClose}
    />
  );
}

const picked = () =>
  ['kim', 'sam'].filter(userID => {
    const row = screen.queryByTestId(`new-host-${userID}`);
    const props: Record<string, unknown> | undefined = row?.props;
    const state = props?.accessibilityState as {checked?: boolean} | undefined;
    return props?.['aria-checked'] ?? state?.checked;
  });
const confirm = () => act(() => mockConfirm?.onConfirm());

beforeEach(() => {
  jest.clearAllMocks();
});

describe('LeaveSessionModal', () => {
  it('tells a member that their drinks stay, and asks nothing else', () => {
    render(modal(shared({sam, kim}), 'sam'));
    expect(screen.getByTestId('leave-session-prompt')).toHaveTextContent(
      'sharedSessionAdmin.leavePrompt',
    );
    expect(screen.queryByTestId('new-host-kim')).toBeNull();
    confirm();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(leaveSession).toHaveBeenCalledWith(SESSION_ID, undefined);
  });

  it('has the longest-standing member picked for the host', () => {
    render(modal(shared({sam, kim}), 'host'));
    expect(screen.queryByTestId('new-host-host')).toBeNull();
    expect(picked()).toEqual(['kim']);
    confirm();
    expect(leaveSession).toHaveBeenCalledWith(SESSION_ID, 'kim');
  });

  it('hands over to whoever the host picks', () => {
    render(modal(shared({sam, kim}), 'host'));
    fireEvent.press(screen.getByTestId('new-host-sam'));
    expect(picked()).toEqual(['sam']);
    confirm();
    expect(leaveSession).toHaveBeenCalledWith(SESSION_ID, 'sam');
  });

  it('falls back when the one they picked leaves meanwhile', () => {
    const {rerender} = render(modal(shared({sam, kim}), 'host'));
    fireEvent.press(screen.getByTestId('new-host-sam'));
    rerender(modal(shared({sam: {...sam, status: 'left'}, kim}), 'host'));
    expect(picked()).toEqual(['kim']);
    confirm();
    expect(leaveSession).toHaveBeenCalledWith(SESSION_ID, 'kim');
  });

  it('says that the session ends when the last one leaves', () => {
    render(
      modal(
        shared({sam: {...sam, status: 'left'}, kim: {status: 'invited'}}),
        'host',
      ),
    );
    expect(screen.getByTestId('leave-session-prompt')).toHaveTextContent(
      'sharedSessionAdmin.leaveLastPrompt',
    );
    expect(picked()).toEqual([]);
    confirm();
    expect(leaveSession).toHaveBeenCalledWith(SESSION_ID, undefined);
  });
});
