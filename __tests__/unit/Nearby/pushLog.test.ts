/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import Log from '@libs/Log';
import * as Pusher from '@libs/Pusher/pusher';
import PusherUtils from '@libs/PusherUtils';
import CONST from '@src/CONST';

/**
 * Every push is logged with what it carries. That somebody is nearby must not
 * be: the log leaves the phone.
 */
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), hmmm: jest.fn()},
}));
jest.mock('@libs/NetworkConnection', () => ({
  __esModule: true,
  default: {triggerReconnectionCallbacks: jest.fn()},
}));
jest.mock('@libs/Pusher/pusher', () => ({
  subscribe: jest.fn(() => Promise.resolve()),
}));

// eslint-disable-next-line @typescript-eslint/unbound-method -- a mock, only read
const mockedInfo = jest.mocked(Log.info);

/** Push something to the user's channel. Answers what their handler got. */
function push(data: Array<{key: string; value: unknown}>): unknown {
  let received: unknown;
  PusherUtils.subscribeToPrivateUserChannelEvent(
    'onyxApiUpdate',
    'petr',
    pushed => {
      received = pushed;
    },
  );
  const receive = jest.mocked(Pusher.subscribe).mock.calls[0][2] as (
    pushed: unknown,
  ) => void;
  receive({eventType: 'onyxApiUpdate', data, lastUpdateID: 5});
  return received;
}

beforeEach(() => {
  jest.clearAllMocks();
});

it('keeps who is nearby out of the log, and still hands the push on', () => {
  const data = [
    {key: 'userDataList', value: {}},
    {key: CONST.NEARBY.MATCHES_KEY, value: {kuba: {at: 1}}},
  ];
  expect(push(data)).toMatchObject({data});
  expect(mockedInfo).toHaveBeenCalledTimes(1);
  expect(mockedInfo.mock.calls[0][0]).toContain('onyxApiUpdate');
  expect(JSON.stringify(mockedInfo.mock.calls)).not.toMatch(
    new RegExp(`kuba|${CONST.NEARBY.MATCHES_KEY}`),
  );
});

it('logs any other push with what it carries', () => {
  const data = [{key: 'userDataList', value: {}}];
  push(data);
  expect(mockedInfo.mock.calls[0][2]).toMatchObject({data});
});
