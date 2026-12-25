/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open and the store's SDK deliver it */

/**
 * Everything about Kiroku Plus for a component (`usePlus`), against real Onyx:
 * the flag, the override, who has it, and what a tester pretends.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import usePlus from '@hooks/usePlus';
import usePlusFeature from '@hooks/usePlusFeature';
import usePlusLimit from '@hooks/usePlusLimit';
import * as FeatureFlags from '@libs/FeatureFlags';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusRecord} from '@src/types/onyx';

const mockConfig = {IS_IN_PRODUCTION: false, IS_IN_ADHOC: false};
jest.mock('@src/CONFIG', () => {
  const actual = jest.requireActual<{default: Record<string, unknown>}>(
    '@src/CONFIG',
  );
  return {
    __esModule: true,
    default: new Proxy(actual.default, {
      get: (target, key: string) =>
        key in mockConfig
          ? mockConfig[key as keyof typeof mockConfig]
          : target[key],
    }),
  };
});
// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const DAY = 24 * 60 * 60 * 1000;
const ME = 'account-a';

const record: PlusRecord = {
  status: 'active',
  since: Date.now() - 40 * DAY,
  expires_at: Date.now() + 20 * DAY,
  will_renew: true,
  store: 'APP_STORE',
  updated_at: Date.now(),
};

async function setConfig(
  flags: Record<string, boolean>,
  plus_plan?: unknown,
): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, {
      app_settings: {},
      maintenance: {maintenance_mode: false},
      feature_flags: flags,
      plus_plan,
    });
  });
}

const merge = (update: () => Promise<unknown>) =>
  act(async () => {
    await update();
  });

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockConfig.IS_IN_PRODUCTION = false;
  await act(async () => {
    await Onyx.clear();
    FeatureFlags.setAccountID(ME);
  });
});

describe('with the flag off', () => {
  it('opens every gate, but still knows who pays', async () => {
    await merge(() => Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {plus: record}));
    const {result} = renderHook(() => usePlus());

    expect(result.current.isPlanOn).toBe(false);
    expect(result.current.canUse('CUSTOM_PALETTE')).toBe(true);
    expect(result.current.limitOf('SESSION_PHOTOS')).toBe(20);
    expect(result.current.limitOf('OWN_CREWS')).toBe(20);
    expect(result.current.hasPlus).toBe(true);
    expect(result.current.state).toMatchObject({
      status: 'active',
      endsAt: record.expires_at,
      store: 'APP_STORE',
    });
  });
});

describe('with the flag on', () => {
  it('closes the gates, and opens them when the server says so', async () => {
    await setConfig({KIROKU_PLUS: true});
    await merge(() => Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, true));
    const {result} = renderHook(() => ({
      plus: usePlus(),
      canMix: usePlusFeature('CUSTOM_PALETTE'),
      photos: usePlusLimit('SESSION_PHOTOS'),
    }));

    expect(result.current.plus.state.isKnown).toBe(true);
    expect(result.current.canMix).toBe(false);
    expect(result.current.photos).toBe(20);

    await merge(() => Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {plus: record}));
    expect(result.current.plus.hasPlus).toBe(true);
    expect(result.current.canMix).toBe(true);
    expect(result.current.photos).toBe(40);
  });

  it("doesn't know until the server has answered", async () => {
    await setConfig({KIROKU_PLUS: true});
    const {result} = renderHook(() => usePlus());
    expect(result.current.state.isKnown).toBe(false);
    await merge(() => Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, true));
    expect(result.current.state.isKnown).toBe(true);
  });

  it("believes this phone's store, except for the limits", async () => {
    await setConfig({KIROKU_PLUS: true});
    await merge(() =>
      Onyx.set(ONYXKEYS.PLUS_STORE_STATE, {
        accountID: ME,
        isActive: true,
        status: 'active',
        expiresAt: Date.now() + 30 * DAY,
        updatedAt: Date.now(),
      }),
    );
    const {result} = renderHook(() => usePlus());
    expect(result.current.hasPlus).toBe(true);
    expect(result.current.state.hasServerPlus).toBe(false);
    expect(result.current.canUse('CUSTOM_PALETTE')).toBe(true);
    expect(result.current.limitOf('SESSION_PHOTOS')).toBe(20);

    // Another account on the same phone.
    act(() => FeatureFlags.setAccountID('account-b'));
    expect(result.current.hasPlus).toBe(false);
  });

  it('follows an override, and variant B for whoever has it', async () => {
    const override = {
      features: {SESSION_PHOTOS: {free: 30}},
      variant_b: {features: {SESSION_PHOTOS: {free: 10}}},
    };
    await setConfig({KIROKU_PLUS: true}, override);
    const {result} = renderHook(() => usePlusLimit('SESSION_PHOTOS'));
    expect(result.current).toBe(30);
    await setConfig({KIROKU_PLUS: true, KIROKU_PLUS_B: true}, override);
    expect(result.current).toBe(10);
  });
});

describe('the lab', () => {
  const LAB = {
    plan: 'on',
    identity: 'plus',
    treatments: {SHARED_SESSION_PEOPLE: 'friction'},
  } as const;

  it('wins over the flag and over who they are', async () => {
    await merge(() => Onyx.set(ONYXKEYS.PLUS_LAB, LAB));
    const {result} = renderHook(() => ({
      plus: usePlus(),
      isOn: useIsPlusPlanOn(),
    }));
    expect(result.current.isOn).toBe(true);
    expect(result.current.plus.isPlanOn).toBe(true);
    expect(result.current.plus.hasPlus).toBe(true);

    await merge(() => Onyx.merge(ONYXKEYS.PLUS_LAB, {identity: 'free'}));
    expect(result.current.plus.limitOf('SHARED_SESSION_PEOPLE')).toBe(5);
  });

  it('counts for nothing in a build for the stores', async () => {
    mockConfig.IS_IN_PRODUCTION = true;
    await merge(() => Onyx.set(ONYXKEYS.PLUS_LAB, LAB));
    const {result} = renderHook(() => usePlus());
    expect(result.current.isPlanOn).toBe(false);
    expect(result.current.hasPlus).toBe(false);
  });
});
