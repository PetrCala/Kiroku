/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The two reads of one page of `GET /v1/users/:uid/sessions`: the user's own
 * (Home's feed) and a friend's (the list on their profile, docs/session-feed.md
 * 10). What goes out, and what the caller gets to know about the answer.
 */
import {READ_COMMANDS} from '@libs/API/types';
import {
  fetchFriendSessionsPage,
  fetchSessionsPage,
} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

const mockRequest = jest.fn();
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: (
    command: string,
    parameters: Record<string, unknown>,
  ): Promise<unknown> => mockRequest(command, parameters) as Promise<unknown>,
}));

jest.mock('@libs/SessionHistory', () => ({
  __esModule: true,
  getAppliedUpdateCount: () => 7,
}));

jest.mock('@libs/JoinedSessionUtils', () => ({
  __esModule: true,
  isJoinedSessionsEnabled: () => false,
}));

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
}));

const ME = 'me';
const ANN = 'ann';

/** What the server merges into the map of sessions. */
function sessionsUpdate(byUser: Record<string, unknown>) {
  return {
    onyxMethod: 'merge',
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: byUser,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('fetchFriendSessionsPage', () => {
  it("asks for the friend's page, not stamped as a read of the user's own", async () => {
    mockRequest.mockResolvedValue(undefined);
    await fetchFriendSessionsPage(ANN, 2000);

    expect(mockRequest).toHaveBeenCalledWith(READ_COMMANDS.OPEN_SESSIONS_PAGE, {
      userID: ANN,
      before: 2000,
      limit: CONST.SESSION_FEED_PAGE_SIZE,
    });
  });

  it('asks for as many as it is told to', async () => {
    mockRequest.mockResolvedValue(undefined);
    await fetchFriendSessionsPage(ANN, undefined, 100);

    expect(mockRequest).toHaveBeenCalledWith(READ_COMMANDS.OPEN_SESSIONS_PAGE, {
      userID: ANN,
      before: undefined,
      limit: 100,
    });
  });

  it('says where the next page starts and hands on the sessions it brought', async () => {
    mockRequest.mockResolvedValue({
      jsonCode: 200,
      onyxData: [
        sessionsUpdate({
          [ANN]: {recent: {start_time: 3000}, old: {start_time: 2000}},
          bob: {his: {start_time: 2500}},
        }),
        {onyxMethod: 'merge', key: ONYXKEYS.USER_DATA_LIST, value: {[ANN]: {}}},
      ],
      sessionsPage: {nextCursor: 2000, count: 2},
    });

    expect(await fetchFriendSessionsPage(ANN, undefined)).toEqual({
      nextCursor: 2000,
      count: 2,
      sessions: {recent: {start_time: 3000}, old: {start_time: 2000}},
    });
  });

  // Every session of the page is one the viewer may not see.
  it('takes a page with nothing to show for a page', async () => {
    mockRequest.mockResolvedValue({
      jsonCode: 200,
      onyxData: [sessionsUpdate({[ANN]: {}})],
      sessionsPage: {nextCursor: 1500, count: 0},
    });

    expect(await fetchFriendSessionsPage(ANN, 2000)).toEqual({
      nextCursor: 1500,
      count: 0,
      sessions: {},
    });
  });

  it('has no page when there was no answer', async () => {
    mockRequest.mockResolvedValue(undefined);
    expect(await fetchFriendSessionsPage(ANN, 2000)).toBeUndefined();
  });

  // The server drops their sessions from the device and sends no page.
  it('has no page when the friend can no longer be read', async () => {
    mockRequest.mockResolvedValue({
      jsonCode: 200,
      onyxData: [sessionsUpdate({[ANN]: null})],
    });
    expect(await fetchFriendSessionsPage(ANN, 2000)).toBeUndefined();
  });

  it("has no page when the answer's sessions were never applied", async () => {
    mockRequest.mockResolvedValue({
      jsonCode: 200,
      sessionsPage: {nextCursor: 1500, count: 3},
    });
    expect(await fetchFriendSessionsPage(ANN, 2000)).toBeUndefined();
  });
});

describe('fetchSessionsPage', () => {
  it("stamps the read of the user's own page, and hands on its cursor", async () => {
    mockRequest.mockResolvedValue({
      jsonCode: 200,
      onyxData: [sessionsUpdate({[ME]: {old: {start_time: 1000}}})],
      sessionsPage: {nextCursor: null, count: 1},
    });

    expect(await fetchSessionsPage(ME, 2000)).toEqual({
      nextCursor: null,
      count: 1,
    });
    expect(mockRequest).toHaveBeenCalledWith(READ_COMMANDS.OPEN_SESSIONS_PAGE, {
      userID: ME,
      before: 2000,
      limit: CONST.SESSION_FEED_PAGE_SIZE,
      updatesAppliedAtRead: 7,
    });
  });
});
