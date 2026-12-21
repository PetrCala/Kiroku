/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Only friends who are in a session right now get their preferences read,
 * and each of them once per mount.
 */
import {renderHook} from '@testing-library/react-native';
import useLiveFriendPreferences from '@hooks/useLiveFriendPreferences';
import {openFriendPreferences} from '@userActions/Preferences';
import type {UserStatusList} from '@src/types/onyx';

jest.mock('@userActions/Preferences', () => ({
  __esModule: true,
  openFriendPreferences: jest.fn(() => Promise.resolve()),
}));

const mockedOpen = jest.mocked(openFriendPreferences);
const NOW = Date.now();

const statuses = {
  live: {latest_session: {ongoing: true, start_time: NOW - 60 * 1000}},
  done: {
    latest_session: {
      ongoing: false,
      start_time: NOW - 3 * 60 * 60 * 1000,
      end_time: NOW - 60 * 60 * 1000,
    },
  },
} as unknown as UserStatusList;

beforeEach(() => {
  mockedOpen.mockClear();
});

describe('useLiveFriendPreferences', () => {
  it('reads the preferences of live friends only, once each', () => {
    const {rerender} = renderHook(() =>
      useLiveFriendPreferences(['live', 'done', 'hidden'], statuses),
    );
    rerender({});

    expect(mockedOpen).toHaveBeenCalledTimes(1);
    expect(mockedOpen).toHaveBeenCalledWith('live');
  });

  it('reads nothing while nobody is in a session', () => {
    renderHook(() => useLiveFriendPreferences(['done'], statuses));

    expect(mockedOpen).not.toHaveBeenCalled();
  });
});
