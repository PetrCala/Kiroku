/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import useMissingProfiles from '@hooks/useMissingProfiles';
import {DELETED_ACCOUNT_UID} from '@libs/SessionInviteUtils';
import {fetchUserProfiles} from '@userActions/Profile';

let mockUserData: Record<string, unknown> = {};
let mockIsOffline = false;

jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUserData,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUserProfiles: jest.fn(),
}));
jest.mock('@libs/SessionInviteUtils', () => ({
  __esModule: true,
  DELETED_ACCOUNT_UID: 'gone',
}));

const mockedFetch = jest.mocked(fetchUserProfiles);
const known = (...userIDs: string[]) =>
  Object.fromEntries(
    userIDs.map(userID => [userID, {profile: {display_name: userID}}]),
  );

async function render(initialProps: string[]) {
  const view = renderHook((userIDs: string[]) => useMissingProfiles(userIDs), {
    initialProps,
  });
  await act(async () => {});
  return {
    ...view,
    update: async (userIDs: string[]) => {
      view.rerender(userIDs);
      await act(async () => {});
    },
  };
}

type Result = {current: ReturnType<typeof useMissingProfiles>};
const pending = (result: Result) => [...result.current.pendingIDs];

beforeEach(() => {
  mockUserData = {};
  mockIsOffline = false;
  mockedFetch.mockReset();
  mockedFetch.mockResolvedValue(undefined as never);
});

it('asks for everybody missing in one request', async () => {
  mockUserData = known('ann');
  await render(['ann', 'bob', 'cat', 'bob', '', DELETED_ACCOUNT_UID]);
  expect(mockedFetch.mock.calls).toEqual([[['bob', 'cat']]]);
});

it('asks for nothing when everybody is here', async () => {
  mockUserData = known('ann');
  const {result} = await render(['ann']);
  expect(mockedFetch).not.toHaveBeenCalled();
  expect(pending(result)).toEqual([]);
});

it('waits for somebody until the answer came, with a profile or without', async () => {
  let answer: () => void = () => {};
  mockedFetch.mockReturnValueOnce(
    new Promise<void>(resolve => {
      answer = resolve;
    }) as never,
  );
  mockUserData = known('ann');
  const {result} = await render(['ann', 'bob', DELETED_ACCOUNT_UID]);
  expect(pending(result)).toEqual(['bob']);
  await act(async () => answer());
  // The account is gone: no profile, and no further asking either.
  expect(pending(result)).toEqual([]);
  expect(mockedFetch).toHaveBeenCalledTimes(1);
});

it('asks only for who is new in a longer list', async () => {
  const {update} = await render(['bob']);
  await update(['bob', 'cat']);
  expect(mockedFetch.mock.calls).toEqual([[['bob']], [['cat']]]);
});

it('stops waiting when the request fails, and asks again on retry', async () => {
  mockedFetch.mockRejectedValueOnce(new Error('No'));
  const {result} = await render(['bob']);
  expect(pending(result)).toEqual([]);
  mockedFetch.mockReturnValueOnce(new Promise(() => {}));
  await act(async () => result.current.retry());
  expect(mockedFetch.mock.calls).toEqual([[['bob']], [['bob']]]);
  // The row is on the screen by now, and doesn't turn back into a placeholder.
  expect(pending(result)).toEqual([]);
});

it('waits for nobody while offline, and asks on reconnect', async () => {
  mockIsOffline = true;
  const {result, update} = await render(['bob']);
  expect(mockedFetch).not.toHaveBeenCalled();
  expect(pending(result)).toEqual([]);
  mockIsOffline = false;
  mockedFetch.mockReturnValueOnce(new Promise(() => {}));
  await update(['bob']);
  expect(mockedFetch.mock.calls).toEqual([[['bob']]]);
  expect(pending(result)).toEqual([]);
});
