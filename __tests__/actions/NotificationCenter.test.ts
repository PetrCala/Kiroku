/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- this test mocks the API and Onyx modules the action under test calls */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {getKirokuRoute} from '@libs/API/kirokuRoutes';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {
  markNotificationsSeen,
  openNotifications,
  reportNotificationsSeen,
} from '@userActions/NotificationCenter';
import ONYXKEYS from '@src/ONYXKEYS';

let mockIsOffline = false;

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    // Storage has nothing.
    connectWithoutView: ({callback}: {callback: () => void}) => callback(),
    disconnect: jest.fn(),
    merge: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));

jest.mock('@libs/Network/NetworkStore', () => ({
  isOffline: () => mockIsOffline,
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const sent = () => mockedRequest.mock.calls.map(call => call.slice(0, 2));

beforeEach(() => {
  jest.clearAllMocks();
  mockIsOffline = false;
  mockedRequest.mockReset();
  mockedRequest.mockResolvedValue({jsonCode: 200, onyxData: []});
});

// What becomes of an older page is in `unit/NotificationCenter/seenQueue`, on a
// real store.
describe('openNotifications', () => {
  it('reads the newest page, and older ones by the cursor it was given', async () => {
    await expect(openNotifications()).resolves.toBe('done');
    await openNotifications('opaque==');

    expect(sent()).toEqual([
      [READ_COMMANDS.OPEN_NOTIFICATIONS, {limit: 20, before: undefined}],
      [READ_COMMANDS.OPEN_NOTIFICATIONS, {limit: 20, before: 'opaque=='}],
    ]);
  });

  it('takes a server without the route for one with nothing to list', async () => {
    mockedRequest.mockRejectedValueOnce(
      new HttpsError({message: 'Not Found', status: '404'}),
    );
    await expect(openNotifications()).resolves.toBe('done');
  });

  it('tells when there was no answer', async () => {
    mockedRequest.mockResolvedValueOnce(undefined);
    await expect(openNotifications()).resolves.toBe('failed');
    mockedRequest.mockRejectedValueOnce(
      new HttpsError({message: 'Interrupted', status: '500'}),
    );
    await expect(openNotifications()).resolves.toBe('failed');
    mockedRequest.mockRejectedValueOnce(new Error('Failed to fetch'));
    await expect(openNotifications()).resolves.toBe('failed');
  });
});

describe('what was seen', () => {
  beforeEach(async () => {
    // A page that came clears the 404 above.
    await openNotifications();
    mockedRequest.mockClear();
  });

  it('is kept on the device at once, for this user only, and sent', () => {
    markNotificationsSeen('user-1', 500);
    expect(Onyx.merge).toHaveBeenCalledWith(ONYXKEYS.NOTIFICATIONS_SEEN_AT, {
      'user-1': 500,
    });
    expect(sent()).toEqual([
      [SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN, {seenAt: 500}],
    ]);
    expect(API.write).not.toHaveBeenCalled();
  });

  it('is only kept while offline', async () => {
    mockIsOffline = true;
    markNotificationsSeen('user-1', 600);
    await reportNotificationsSeen(600);
    expect(Onyx.merge).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([]);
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
    const route = getKirokuRoute(
      SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN,
    );
    expect(route?.method).toBe('post');
    expect(route?.path).toBe('/v1/notifications/seen');
  });
});
