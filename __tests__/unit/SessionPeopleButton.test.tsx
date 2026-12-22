/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The live session header's one control for the people in it (RFC §7.2): it
 * invites on a solo session, and once the session is shared it shows who is
 * in it, the host with a crown, and opens the members.
 */
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import React from 'react';
import SessionPeopleButton from '@components/DrinkingSessionWindow/SessionPeopleButton';
import Navigation from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {SharedSession} from '@src/types/onyx';

const SESSION_ID = '-Nshared1';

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
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({icon: '#000000'}),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Tooltip', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ProfileImage', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({photoUrl}: {photoUrl?: string}) => (
      <View testID={`face-${photoUrl ?? ''}`} />
    ),
  };
});
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});

function sharedWith(count: number): SharedSession {
  const ids = Array.from({length: count}, (_, index) => `uid-${index}`);
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: 1,
    end_time: 1,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: 'uid-0',
    members: Object.fromEntries(
      ids.map((id, index) => [
        id,
        {
          role:
            index === 0
              ? CONST.SESSION.MEMBER_ROLE.ADMIN
              : CONST.SESSION.MEMBER_ROLE.MEMBER,
          status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
          joined_at: index,
        },
      ]),
    ),
    member_profiles: Object.fromEntries(
      ids.map(id => [id, {display_name: id, photo_url: `${id}.jpg`}]),
    ),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SessionPeopleButton', () => {
  it('invites people to a solo session', () => {
    render(<SessionPeopleButton sessionId={SESSION_ID} />);
    fireEvent.press(screen.getByTestId('session-invite-button'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_INVITE.getRoute(SESSION_ID),
    );
    expect(screen.queryByTestId('session-members-button')).toBeNull();
  });

  it('still invites once shared while the user is alone in it', () => {
    render(
      <SessionPeopleButton
        sessionId={SESSION_ID}
        sharedSession={sharedWith(1)}
      />,
    );
    expect(screen.getByTestId('session-invite-button')).toBeTruthy();
    expect(screen.queryByTestId('session-members-button')).toBeNull();
  });

  it('shows the members once someone is invited, even before they join', () => {
    const shared = sharedWith(1);
    render(
      <SessionPeopleButton
        sessionId={SESSION_ID}
        sharedSession={{
          ...shared,
          members: {
            ...shared.members,
            'uid-invited': {
              role: CONST.SESSION.MEMBER_ROLE.MEMBER,
              status: CONST.SESSION.MEMBER_STATUS.INVITED,
              invited_at: 2,
            },
          },
        }}
      />,
    );
    expect(screen.getByTestId('session-members-count')).toHaveTextContent('1');
    expect(screen.queryByTestId('session-invite-button')).toBeNull();
  });

  it('shows who is in a shared session and opens the members', () => {
    render(
      <SessionPeopleButton
        sessionId={SESSION_ID}
        sharedSession={sharedWith(5)}
      />,
    );
    expect(screen.getByTestId('session-members-count')).toHaveTextContent('5');
    // Three faces at most, the host first.
    expect(screen.getByTestId('face-uid-0.jpg')).toBeTruthy();
    expect(screen.getByTestId('face-uid-2.jpg')).toBeTruthy();
    expect(screen.queryByTestId('face-uid-3.jpg')).toBeNull();
    expect(
      screen.getByLabelText(
        'sharedSessionLive.membersLabel:{"count":5,"hostName":"uid-0"}',
      ),
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId('session-members-button'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_MEMBERS.getRoute(SESSION_ID),
    );
  });

  it('puts the crown on the host alone, and moves it with a handover', () => {
    const shared = sharedWith(3);
    const {rerender} = render(
      <SessionPeopleButton sessionId={SESSION_ID} sharedSession={shared} />,
    );
    expect(screen.getAllByTestId('session-host-crown')).toHaveLength(1);
    expect(
      within(screen.getByTestId('session-member-face-uid-0')).getByTestId(
        'session-host-crown',
      ),
    ).toBeTruthy();

    const {members} = shared;
    rerender(
      <SessionPeopleButton
        sessionId={SESSION_ID}
        sharedSession={{
          ...shared,
          admin_uid: 'uid-2',
          members: {
            ...members,
            'uid-0': {
              ...members['uid-0'],
              role: CONST.SESSION.MEMBER_ROLE.MEMBER,
            },
            'uid-2': {
              ...members['uid-2'],
              role: CONST.SESSION.MEMBER_ROLE.ADMIN,
            },
          },
        }}
      />,
    );
    expect(screen.getAllByTestId('session-host-crown')).toHaveLength(1);
    expect(
      within(screen.getByTestId('session-member-face-uid-2')).getByTestId(
        'session-host-crown',
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        'sharedSessionLive.membersLabel:{"count":3,"hostName":"uid-2"}',
      ),
    ).toBeTruthy();
  });
});
