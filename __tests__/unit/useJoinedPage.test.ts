/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * When the page behind a joint entry reads the sessions, and whether they count
 * as current meanwhile. Somebody in the link is pushed every change, and for
 * somebody who isn't, what was read is as old as the last look. What the page
 * says is in `JoinedSessionScreen.test`.
 */
import {act, renderHook} from '@testing-library/react-native';
import useJoinedPage from '@hooks/useJoinedPage';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import {openJoinedEntries} from '@userActions/JoinedSession';

const LINK = 'j1';

let mockOwnSessionId: string | undefined;
jest.mock('@hooks/useJoinedEntries', () => ({
  __esModule: true,
  default: () => ({
    parts: [{}],
    others: [],
    ownSessionId: mockOwnSessionId,
    hasLoaded: true,
  }),
}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
let mockIsOnScreen = true;
jest.mock('@hooks/useIsOnScreen', () => ({
  __esModule: true,
  default: () => mockIsOnScreen,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@userActions/JoinedSession', () => ({openJoinedEntries: jest.fn()}));

/** The reads that are out, to be answered one by one. */
let waiting: Array<(result: {kind: 'ok' | 'unknown'}) => void> = [];
const answer = (kind: 'ok' | 'unknown' = 'ok') =>
  act(async () => waiting.shift()?.({kind}));
const isCurrent = () => JoinedEntriesReads.isCurrent(LINK);
const askedTimes = () => jest.mocked(openJoinedEntries).mock.calls.length;

function open() {
  const view = renderHook(() => useJoinedPage(LINK));
  return {
    ...view,
    setOnScreen: (isOnScreen: boolean) => {
      mockIsOnScreen = isOnScreen;
      view.rerender({});
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  waiting = [];
  mockIsOnScreen = true;
  mockOwnSessionId = undefined;
  JoinedEntriesReads.expire(LINK);
  jest.mocked(openJoinedEntries).mockImplementation(joinedID =>
    JoinedEntriesReads.readOnce(
      joinedID,
      () =>
        new Promise(resolve => {
          waiting.push(resolve);
        }),
    ),
  );
});

describe("somebody who isn't in the link", () => {
  it('has them current for one look only, and reads them at the next', async () => {
    const {setOnScreen} = open();
    expect([askedTimes(), isCurrent()]).toEqual([1, false]);
    await answer();
    expect(isCurrent()).toBe(true);

    // Another screen over the page, or another app.
    setOnScreen(false);
    expect(isCurrent()).toBe(false);
    setOnScreen(true);
    expect([askedTimes(), isCurrent()]).toEqual([2, false]);
    await answer();
    expect(isCurrent()).toBe(true);
  });

  it('finds them old when the page is opened anew', async () => {
    const {unmount} = open();
    await answer();
    unmount();
    expect(isCurrent()).toBe(false);
  });

  it("doesn't count a read that was out when they looked away", async () => {
    const {setOnScreen} = open();
    setOnScreen(false);
    await answer();
    expect(isCurrent()).toBe(false);
    setOnScreen(true);
    expect(askedTimes()).toBe(2);
  });
});

it('reads them again when the answer to an older read comes last', async () => {
  const {setOnScreen} = open();
  setOnScreen(false);
  setOnScreen(true);
  const [older] = waiting.splice(0, 1);
  await answer();
  expect(isCurrent()).toBe(true);
  // That one has just replaced what the newer one brought.
  await act(async () => older({kind: 'ok'}));
  expect([askedTimes(), isCurrent()]).toEqual([3, false]);
  await answer();
  expect([askedTimes(), isCurrent()]).toEqual([3, true]);
});

describe('somebody in the link', () => {
  it('keeps them current while they are read again', async () => {
    mockOwnSessionId = 'mine';
    const {setOnScreen, unmount} = open();
    await answer();
    setOnScreen(false);
    expect(isCurrent()).toBe(true);
    setOnScreen(true);
    expect([askedTimes(), isCurrent()]).toEqual([2, true]);
    await answer();
    unmount();
    expect(isCurrent()).toBe(true);
  });

  it('is one also when only the read says so', async () => {
    const {rerender} = open();
    await answer();
    mockOwnSessionId = 'mine';
    rerender({});
    expect(isCurrent()).toBe(true);
  });

  it('has them read once something is pushed after a read that failed', async () => {
    mockOwnSessionId = 'mine';
    const {result} = open();
    await answer('unknown');
    expect(isCurrent()).toBe(false);
    act(() =>
      JoinedEntriesReads.notePush([
        {onyxMethod: 'merge', key: `joinedEntries_${LINK}`, value: {}},
      ]),
    );
    expect(askedTimes()).toBe(2);
    await answer();
    expect(isCurrent()).toBe(true);
    expect(result.current.status).toBe('ready');
  });
});
