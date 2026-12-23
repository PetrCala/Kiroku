/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- this test mocks the API and Onyx modules the action under test calls */
import * as API from '@libs/API';
import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {
  markNotificationsSeen,
  openNotifications,
} from '@userActions/NotificationCenter';
import ONYXKEYS from '@src/ONYXKEYS';
import type Request from '@src/types/onyx/Request';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedWrite = jest.mocked(API.write);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('openNotifications', () => {
  it('reads the newest page, and older ones by the cursor it was given', async () => {
    mockedRequest.mockResolvedValue({jsonCode: 200, onyxData: []});

    await expect(openNotifications()).resolves.toBe(true);
    await expect(openNotifications('opaque==')).resolves.toBe(true);

    expect(mockedRequest.mock.calls.map(call => call.slice(0, 2))).toEqual([
      [READ_COMMANDS.OPEN_NOTIFICATIONS, {limit: 20, before: undefined}],
      [READ_COMMANDS.OPEN_NOTIFICATIONS, {limit: 20, before: 'opaque=='}],
    ]);
  });

  it('takes a server without the route for one with nothing to list', async () => {
    mockedRequest.mockRejectedValueOnce(
      new HttpsError({message: 'Not Found', status: '404'}),
    );
    await expect(openNotifications()).resolves.toBe(true);
  });

  it('tells when there was no answer', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);
    await expect(openNotifications()).resolves.toBe(false);
    mockedRequest.mockRejectedValueOnce(
      new HttpsError({message: 'Interrupted', status: '500'}),
    );
    await expect(openNotifications()).resolves.toBe(false);
    mockedRequest.mockRejectedValueOnce(new Error('Failed to fetch'));
    await expect(openNotifications()).resolves.toBe(false);
  });
});

describe('markNotificationsSeen', () => {
  it('clears the bell on the device at once, for this user only', () => {
    markNotificationsSeen('user-1', 500);

    expect(mockedWrite).toHaveBeenCalledTimes(1);
    const [command, parameters, onyxData] = mockedWrite.mock.calls[0];
    expect(command).toBe(WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN);
    expect(parameters).toEqual({seenAt: 500});
    expect(onyxData).toEqual({
      optimisticData: [
        {
          onyxMethod: 'merge',
          key: ONYXKEYS.NOTIFICATIONS_SEEN_AT,
          value: {'user-1': 500},
        },
      ],
    });
  });

  it('takes the place of an earlier one still in the queue', () => {
    markNotificationsSeen('user-1', 500);
    const resolver = mockedWrite.mock.calls[0][3];
    const seen: Request = {command: WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN};
    const other: Request = {command: WRITE_COMMANDS.ACCEPT_FRIEND_REQUEST};
    const resolve = (queue: Request[]) =>
      resolver?.checkAndFixConflictingRequest?.(queue, seen).conflictAction;

    expect(resolve([other, seen])).toMatchObject({type: 'replace', index: 1});
    expect(resolve([other])).toMatchObject({type: 'push'});
  });
});

describe('the routes', () => {
  it('reads pages from /v1/notifications', () => {
    const route = getKirokuRoute(READ_COMMANDS.OPEN_NOTIFICATIONS);
    expect(route?.method).toBe('get');
    expect(route?.path).toBe('/v1/notifications');
    expect(route?.toQuery?.({limit: 20, before: undefined})).toEqual({
      limit: 20,
    });
    expect(route?.toQuery?.({limit: 20, before: 'opaque=='})).toEqual({
      limit: 20,
      before: 'opaque==',
    });
  });

  it('posts what was seen', () => {
    const route = getKirokuRoute(WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN);
    expect(route?.method).toBe('post');
    expect(route?.path).toBe('/v1/notifications/seen');
  });
});
