/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * `subscribe` waits for running interactions, and the socket can be gone by
 * then: a sign-out or a forced update disconnects. An error thrown that late
 * has no caller to catch it.
 */
import {InteractionManager} from 'react-native';
import * as Pusher from '@libs/Pusher/pusher';

const mockSubscribe = jest.fn(() => ({bind: jest.fn()}));
jest.mock('@libs/Pusher/library', () => ({
  __esModule: true,
  default: class {
    connection = {bind: () => {}};

    channel = () => undefined;

    subscribe = mockSubscribe;

    disconnect = () => {};
  },
}));

const CHANNEL = 'private-user-1';

let runDeferred: () => void = () => {};

beforeEach(() => {
  mockSubscribe.mockClear();
  jest
    .spyOn(InteractionManager, 'runAfterInteractions')
    .mockImplementation(task => {
      runDeferred = task as () => void;
      return {} as ReturnType<typeof InteractionManager.runAfterInteractions>;
    });
  Pusher.init({appKey: 'key', cluster: 'eu', authEndpoint: ''});
});

afterEach(() => {
  Pusher.disconnect();
  jest.restoreAllMocks();
});

it('rejects when the socket was disconnected before it got to subscribe', async () => {
  const subscribed = Pusher.subscribe(CHANNEL, 'event');
  Pusher.disconnect();

  expect(runDeferred).not.toThrow();
  await expect(subscribed).rejects.toThrow('[Pusher] No socket');
  expect(mockSubscribe).not.toHaveBeenCalled();
});

it('subscribes when the socket is still there', () => {
  Pusher.subscribe(CHANNEL, 'event');
  runDeferred();

  expect(mockSubscribe).toHaveBeenCalledWith(CHANNEL);
});
