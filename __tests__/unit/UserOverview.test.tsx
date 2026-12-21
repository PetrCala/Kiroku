/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A friend's row says one thing under the name: in a session (since when, how
 * many units), the last session, private, or none yet. A friend who invited
 * the reader shows the invite and a Join button instead.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import UserOverview from '@components/Social/UserOverview';
import type {DrinksToUnits, UserStatus} from '@src/types/onyx';

const NOW = Date.now();
const MINUTE = 60 * 1000;

type TextStub = React.ComponentType<{children?: React.ReactNode}>;

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    preferredLocale: 'en',
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SupporterBadge', () => ({
  __esModule: true,
  SupporterBadgeForUser: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {Text: TextStub};
  return {__esModule: true, default: Text};
});
const mockButtons: Array<{text: string; onPress: () => void}> = [];
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: (props: {text: string; onPress: () => void}) => {
    mockButtons.push(props);
    return null;
  },
}));

function entries(count: number) {
  return Object.fromEntries(
    Array.from({length: count}, (_, index) => [
      `entry-${index}`,
      {
        key: 'beer',
        count: 1,
        ts: NOW - MINUTE,
        created_at: NOW - MINUTE,
        author_uid: 'kuba',
        target_uid: 'kuba',
        source: 'phone',
      },
    ]),
  );
}

function renderRow(
  userStatusData: Partial<UserStatus>,
  extra: Partial<React.ComponentProps<typeof UserOverview>> = {},
): string {
  return JSON.stringify(
    render(
      <UserOverview
        userID="kuba"
        profileData={{display_name: 'Kuba', photo_url: ''}}
        userStatusData={userStatusData as UserStatus}
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...extra}
      />,
    ).toJSON(),
  );
}

beforeEach(() => {
  mockButtons.length = 0;
});

describe('UserOverview status line', () => {
  const liveSession = {
    latest_session: {
      ongoing: true,
      start_time: NOW - 80 * MINUTE,
      schema_version: 2,
      entries: entries(4),
    },
  } as unknown as UserStatus;

  it("counts a live session in units by the friend's own factors", () => {
    const tree = renderRow(liveSession, {
      drinksToUnits: {beer: 1.5} as DrinksToUnits,
    });

    expect(tree).toContain('userOverview.inSessionSinceWithUnits');
    expect(tree).toContain('\\"unitCount\\":6');
  });

  it("leaves the units out while the friend's factors are unknown", () => {
    const tree = renderRow(liveSession);

    expect(tree).toContain('userOverview.inSessionSince ');
    expect(tree).not.toContain('WithUnits');
  });

  it('leaves the count out of a session with no drinks yet', () => {
    const tree = renderRow({
      latest_session: {ongoing: true, start_time: NOW - 5 * MINUTE},
    });

    expect(tree).toContain('userOverview.inSessionSince ');
    expect(tree).not.toContain('WithUnits');
  });

  it('says how long ago the last session ended', () => {
    const tree = renderRow({
      latest_session: {
        ongoing: false,
        start_time: NOW - 3 * 24 * 60 * MINUTE - 60 * MINUTE,
        end_time: NOW - 3 * 24 * 60 * MINUTE,
      },
    });

    expect(tree).toContain('userOverview.lastSessionAgo');
    expect(tree).toContain('3 days ago');
  });

  it('says "Private" for a hidden friend, never "No sessions yet"', () => {
    const tree = renderRow({}, {isPrivate: true});

    expect(tree).toContain('userOverview.private');
    expect(tree).not.toContain('userOverview.noSessionsYet');
  });

  it('says so when a friend has no session yet', () => {
    expect(renderRow({latest_session: null})).toContain(
      'userOverview.noSessionsYet',
    );
  });

  it('shows the invite and a Join button on the row of a friend who invited the reader', () => {
    const onJoinPress = jest.fn();
    const tree = renderRow(
      {
        latest_session: {
          ongoing: true,
          start_time: NOW - 80 * MINUTE,
        },
      },
      {inviteSessionName: 'Pivo u Kuby', onJoinPress},
    );

    expect(tree).toContain('userOverview.invitedYouTo');
    expect(tree).toContain('Pivo u Kuby');
    expect(mockButtons).toHaveLength(1);
    mockButtons[0].onPress();
    expect(onJoinPress).toHaveBeenCalledTimes(1);
  });

  it('has no Join button without an invite', () => {
    renderRow({latest_session: null});

    expect(mockButtons).toHaveLength(0);
  });
});
