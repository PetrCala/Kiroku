/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * `subscribe` waits for running interactions, and the socket can be gone by
 * then: a sign-out or a forced update disconnects. An error thrown that late
 * has no caller to catch it.
 *
 * It also says when the realtime link came back (`onResubscribe`), which is
 * what makes the app fetch the updates it missed.
 */
import {InteractionManager} from 'react-native';
import * as Pusher from '@libs/Pusher/pusher';

type Handlers = Record<string, Array<(data?: unknown) => void>>;

// The handlers bound to the latest socket and its channel.
let mockConnectionHandlers: Handlers = {};
let mockChannelHandlers: Handlers = {};
const mockConnection = {
  socket_id: '',
  bind: (event: string, handler: () => void) => {
    (mockConnectionHandlers[event] ??= []).push(handler);
  },
};
const mockSubscribe = jest.fn(() => ({
  bind: (event: string, handler: () => void) => {
    (mockChannelHandlers[event] ??= []).push(handler);
  },
}));
jest.mock('@libs/Pusher/library', () => ({
  __esModule: true,
  default: class {
    connection = mockConnection;

    constructor() {
      mockConnectionHandlers = {};
      mockChannelHandlers = {};
    }

    channel = () => undefined;

    subscribe = mockSubscribe;

    disconnect = () => {};
  },
}));

const CHANNEL = 'private-user-1';

let runDeferred: () => void = () => {};

function emit(handlers: Handlers, event: string) {
  handlers[event]?.forEach(handler => handler());
}

function connectAs(socketID: string) {
  mockConnection.socket_id = socketID;
  emit(mockConnectionHandlers, 'connected');
}

function subscriptionSucceeds() {
  emit(mockChannelHandlers, 'pusher:subscription_succeeded');
}

/** Subscribe the way the app does at launch, and return its `onResubscribe`. */
function subscribeAtLaunch(): jest.Mock {
  const onResubscribe = jest.fn();
  Pusher.subscribe(CHANNEL, 'event', () => {}, onResubscribe);
  runDeferred();
  return onResubscribe;
}

function init() {
  Pusher.init({appKey: 'key', cluster: 'eu', authEndpoint: ''});
}

beforeEach(() => {
  mockSubscribe.mockClear();
  jest
    .spyOn(InteractionManager, 'runAfterInteractions')
    .mockImplementation(task => {
      runDeferred = task as () => void;
      return {} as ReturnType<typeof InteractionManager.runAfterInteractions>;
    });
  init();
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

describe('announcing that the realtime link came back', () => {
  it('stays quiet on a first subscription nothing got in the way of', () => {
    connectAs('1.1');
    const onResubscribe = subscribeAtLaunch();
    subscriptionSucceeds();

    expect(onResubscribe).not.toHaveBeenCalled();
  });

  it('announces every subscription after the first', () => {
    connectAs('1.1');
    const onResubscribe = subscribeAtLaunch();
    subscriptionSucceeds();
    connectAs('2.2');
    subscriptionSucceeds();

    expect(onResubscribe).toHaveBeenCalledTimes(1);
  });

  it('announces the first subscription when the connection dropped before it went through', () => {
    connectAs('1.1');
    const onResubscribe = subscribeAtLaunch();
    emit(mockConnectionHandlers, 'connecting_in');
    connectAs('2.2');
    subscriptionSucceeds();

    expect(onResubscribe).toHaveBeenCalledTimes(1);
  });

  it('announces it when pusher-js replaced the connection without a wait', () => {
    connectAs('1.1');
    const onResubscribe = subscribeAtLaunch();
    connectAs('2.2');
    subscriptionSucceeds();

    expect(onResubscribe).toHaveBeenCalledTimes(1);
  });

  it.each(['connecting_in', 'unavailable'])(
    'announces it when the first connection took a while to open (%s)',
    event => {
      emit(mockConnectionHandlers, event);
      connectAs('1.1');
      const onResubscribe = subscribeAtLaunch();
      subscriptionSucceeds();

      expect(onResubscribe).toHaveBeenCalledTimes(1);
    },
  );

  it('does not carry a drop over to the next socket', () => {
    connectAs('1.1');
    emit(mockConnectionHandlers, 'connecting_in');
    Pusher.disconnect();
    init();
    connectAs('2.2');
    const onResubscribe = subscribeAtLaunch();
    subscriptionSucceeds();

    expect(onResubscribe).not.toHaveBeenCalled();
  });
});
