/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open and the lab deliver it */

/**
 * Whether the palette editor opens while Kiroku Plus is on: it waits while the
 * answer to who somebody is may still come, and no longer than that.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useFeatureAccess from '@hooks/useFeatureAccess';
import * as FeatureFlags from '@libs/FeatureFlags';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusLab} from '@src/types/onyx';

/* eslint-disable @typescript-eslint/naming-convention -- mock factory keys, and the server's names */
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
const mockNetwork = {isOffline: false};
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => mockNetwork,
}));

const FOR_EVER = {plus: {status: 'active', never_ends: true}} as const;
/* eslint-enable @typescript-eslint/naming-convention */

const getAccess = async (lab: PlusLab, isOffline: boolean) => {
  mockNetwork.isOffline = isOffline;
  await act(async () => {
    await Onyx.set(ONYXKEYS.PLUS_LAB, lab);
  });
  const {result} = renderHook(() => useFeatureAccess('CUSTOM_COLOR_PALETTE'));
  await act(async () => {
    await Promise.resolve();
  });
  return result.current;
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
    FeatureFlags.setAccountID('account-a');
  });
});

it('waits for the answer while one may come, and is locked when none can', async () => {
  expect(await getAccess({plan: 'on'}, false)).toMatchObject({
    isResolving: true,
    isLocked: false,
  });
  expect(await getAccess({plan: 'on'}, true)).toMatchObject({
    isResolving: false,
    isLocked: true,
  });
});

it('is open without a connection for whoever is known to have Plus', async () => {
  await act(async () => {
    await Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, FOR_EVER);
  });
  expect(await getAccess({plan: 'on'}, true)).toMatchObject({
    isResolving: false,
    isLocked: false,
  });
});

it('hangs on no connection with the plan off', async () => {
  const online = await getAccess({plan: 'off'}, false);
  expect(online).toMatchObject({isResolving: false});
  expect(await getAccess({plan: 'off'}, true)).toEqual(online);
});
