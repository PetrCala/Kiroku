/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The summary's "Everyone" section of a shared session (Sessions v2 W6a): who
 * was in it and how many drinks each had, shown only once someone else was.
 */
import {render, screen, within} from '@testing-library/react-native';
import React from 'react';
import SharedSessionPeople from '@components/SharedSession/SharedSessionPeople';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const SESSION_ID = '-Nshared1';
const ME = 'uid-me';
const JANA = 'uid-jana';
const START = 1_700_000_000_000;

let mockShared: SharedSession | undefined;
let mockIsEnabled = true;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {...actual, __esModule: true, useOnyx: () => [mockShared]};
});
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-me'}}}),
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
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({cardBG: '#ffffff'}),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, default: Text};
});
jest.mock('@components/Section', () => {
  const {Text, View} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
    View: React.ComponentType<Record<string, unknown>>;
  };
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

function entry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: ME,
    target_uid: ME,
    created_at: START,
    ...overrides,
  };
}

const mine: DrinkingSession = {
  id: SESSION_ID,
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  start_time: START,
  end_time: START,
  timezone: 'Europe/Prague',
  type: CONST.SESSION.TYPES.LIVE,
  ongoing: false,
  shared: true,
  entries: {a: entry(), b: entry({ts: START + 1})},
};

function sharedWith(memberIds: string[]): SharedSession {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: START,
    end_time: START,
    ongoing: false,
    timezone: 'Europe/Prague',
    admin_uid: ME,
    members: Object.fromEntries(
      memberIds.map((id, index) => [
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
    member_profiles: {[JANA]: {display_name: 'Jana', photo_url: ''}},
    entries: {
      a: entry(),
      b: entry({ts: START + 1}),
      j: entry({ts: START + 2, author_uid: JANA, target_uid: JANA}),
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockShared = undefined;
});

describe('SharedSessionPeople', () => {
  it('lists everyone with their drink count once someone else was in it', () => {
    mockShared = sharedWith([ME, JANA]);
    render(<SharedSessionPeople sessionId={SESSION_ID} session={mine} />);

    expect(useOpenSharedSession).toHaveBeenCalledWith(SESSION_ID, true);
    expect(screen.getByText('sharedSessionLive.summary.title')).toBeTruthy();
    expect(
      screen.getByTestId(`session-summary-member-${ME}`),
    ).toHaveTextContent('sharedSessionLive.drinkOwner.you2');
    expect(
      screen.getByTestId(`session-summary-member-${JANA}`),
    ).toHaveTextContent('Jana1');
  });

  it('puts the crown on the host alone', () => {
    mockShared = sharedWith([ME, JANA]);
    render(<SharedSessionPeople sessionId={SESSION_ID} session={mine} />);
    expect(screen.getAllByTestId('session-host-crown')).toHaveLength(1);
    expect(
      within(screen.getByTestId(`session-summary-member-${ME}`)).getByLabelText(
        'sharedSessionLive.membersScreen.host',
      ),
    ).toBeTruthy();
  });

  it('shows nothing while the user was alone in it', () => {
    mockShared = sharedWith([ME]);
    render(<SharedSessionPeople sessionId={SESSION_ID} session={mine} />);
    expect(screen.queryByTestId('session-summary-people')).toBeNull();
  });

  it('shows nothing before this device holds the session, or with the flag off', () => {
    render(<SharedSessionPeople sessionId={SESSION_ID} session={mine} />);
    expect(screen.queryByTestId('session-summary-people')).toBeNull();

    mockShared = sharedWith([ME, JANA]);
    mockIsEnabled = false;
    render(<SharedSessionPeople sessionId={SESSION_ID} session={mine} />);
    expect(screen.queryByTestId('session-summary-people')).toBeNull();
  });
});
