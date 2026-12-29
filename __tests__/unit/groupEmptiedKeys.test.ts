/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the server sends */

/**
 * What the server takes away while a group's page is open, on real Onyx: the
 * comparison and the group itself. Onyx says `loading` about an emptied key to
 * whatever mounts next (`useHasReadOnyx`), and that must not keep it from reading.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useGroup from '@hooks/useGroup';
import useGroupMonths from '@hooks/useGroupMonths';
import * as GroupActions from '@userActions/Group';
import ONYXKEYS from '@src/ONYXKEYS';
import {
  buildGroup,
  buildGroupListItem,
  buildGroupMonths,
  GROUP_ID,
  GROUP_KEY,
  GROUP_MONTHS_KEY,
} from '../utils/groupFixtures';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  openGroup: jest.fn(),
  openGroupMonths: jest.fn(),
  isGroupMonthsFresh: jest.fn(() => true),
  getGroupErrorKind: jest.fn((error: {kind: string}) => error.kind),
}));

const mockedOpenGroup = jest.mocked(GroupActions.openGroup);
const mockedOpenMonths = jest.mocked(GroupActions.openGroupMonths);

const settle = () => act(async () => waitForBatchedUpdates());

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockedOpenGroup.mockResolvedValue(undefined);
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.GROUP_LIST]: {
      groups: {[GROUP_ID]: buildGroupListItem()},
      invites: {},
    },
    [GROUP_KEY]: buildGroup({shares_month: true}),
    [GROUP_MONTHS_KEY]: buildGroupMonths(),
  });
  await settle();
});

it('reads the comparison again on the next screen after the server cleared it', async () => {
  mockedOpenMonths.mockRejectedValue({kind: 'rate_limited'});
  const page = renderHook(() => useGroupMonths(GROUP_ID));
  await settle();
  expect(mockedOpenMonths).not.toHaveBeenCalled();

  await act(async () => {
    await Onyx.merge(GROUP_MONTHS_KEY, null);
  });
  await settle();
  expect(mockedOpenMonths).toHaveBeenCalledTimes(1);

  const screen = renderHook(() => useGroupMonths(GROUP_ID));
  await settle();
  expect(mockedOpenMonths).toHaveBeenCalledTimes(2);
  expect(screen.result.current).toMatchObject({
    isLoading: false,
    errorKind: 'rate_limited',
  });

  // The page under it goes on being able to as well.
  page.rerender({});
  await act(async () => page.result.current.refresh());
  expect(mockedOpenMonths).toHaveBeenCalledTimes(3);
});

it('says a group is gone when it is opened again after the user was taken out of it', async () => {
  renderHook(() => useGroup(GROUP_ID));
  await settle();
  expect(mockedOpenGroup).toHaveBeenCalledTimes(1);

  mockedOpenGroup.mockRejectedValue({kind: 'not_found'});
  await act(async () => {
    await Onyx.merge(ONYXKEYS.GROUP_LIST, {groups: {[GROUP_ID]: null}});
    await Onyx.merge(GROUP_KEY, null);
  });
  await settle();

  const again = renderHook(() => useGroup(GROUP_ID));
  await settle();
  expect(mockedOpenGroup).toHaveBeenCalledTimes(2);
  expect(again.result.current.status).toBe('gone');
});
