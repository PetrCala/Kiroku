import {useCallback, useMemo, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import {canUse as canUseFeature, limitOf as getLimit} from '@libs/Plus/access';
import type {AccessContext} from '@libs/Plus/access';
import {getPlusState} from '@libs/Plus/entitlement';
import type {PlusState} from '@libs/Plus/entitlement';
import {getLabOverride} from '@libs/Plus/lab';
import type {PlusFeature, PlusLimitFeature} from '@libs/Plus/plan';
import resolvePlan from '@libs/Plus/resolvePlan';
import type {ResolvedPlan} from '@libs/Plus/resolvePlan';
import getPlusNow from '@libs/Plus/time';
import Visibility from '@libs/Visibility';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config, Network, UserPrivateData} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import useFeatureFlag from './useFeatureFlag';
import useIsPlusPlanOn from './useIsPlusPlanOn';
import usePlusLab from './usePlusLab';

type Plus = {
  /**
   * Whether the plan is there at all. While it isn't, every gate is open, and
   * nothing that came with it shows: no page, no ads, no coin, no new palettes
   */
  isPlanOn: boolean;

  /**
   * Whether they have Plus. True for somebody who pays also while the plan is
   * off, so that they can still see and end it
   */
  hasPlus: boolean;

  /** How their subscription stands */
  state: PlusState;

  /** The plan with everything that overrides it, for `@libs/Plus/access` */
  plan: ResolvedPlan;

  /** Whether they can use a feature. See `canUse` in `@libs/Plus/access` */
  canUse: (feature: PlusFeature) => boolean;

  /** How much of a feature they can have */
  limitOf: (feature: PlusLimitFeature) => number;
};

const HOUR = 60 * 60 * 1000;

const overrideSelector = (config: OnyxEntry<Config>) => config?.plus_plan;
const recordSelector = (data: OnyxEntry<UserPrivateData>) => data?.plus;
const timeSkewSelector = (network: OnyxEntry<Network>) => network?.timeSkew;

/**
 * The hour it is on this phone, for things that end. Looked at when the app comes to the
 * front and on every render, without a timer: a subscription that ends while
 * somebody has the app open can wait.
 */
function getHour(): Timestamp {
  return Math.floor(Date.now() / HOUR) * HOUR;
}

/**
 * Everything about Kiroku Plus for a component: whether it's on, whether they
 * have it, and what they can use (docs/premium.md). Re-renders when an override
 * arrives, when the server or the store has news, and when a tester changes
 * something in the lab.
 */
function usePlus(): Plus {
  const isPlanOn = useIsPlusPlanOn();
  const isBalanceB = useFeatureFlag('KIROKU_PLUS_B');
  const lab = usePlusLab();
  const [override] = useOnyx(ONYXKEYS.CONFIG, {
    selector: overrideSelector,
    canBeMissing: true,
  });
  const [serverRecord] = useOnyx(ONYXKEYS.USER_PRIVATE_DATA, {
    selector: recordSelector,
    canBeMissing: true,
  });
  const [storeState] = useOnyx(ONYXKEYS.PLUS_STORE_STATE, {canBeMissing: true});
  // The server has answered since the app was opened, so what isn't there isn't
  // on its way either.
  const [isLoaded] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED, {canBeMissing: true});
  const accountID = useSyncExternalStore(
    FeatureFlags.subscribe,
    FeatureFlags.getAccountID,
  );
  const hour = useSyncExternalStore(Visibility.onVisibilityChange, getHour);
  // How far the phone's clock is off. A wrong date can't lock out who pays.
  const [timeSkew = 0] = useOnyx(ONYXKEYS.NETWORK, {
    selector: timeSkewSelector,
    canBeMissing: true,
  });

  const isB = lab?.balance ? lab.balance === 'B' : isBalanceB;
  const plan = useMemo(
    () => resolvePlan(override, isB, getLabOverride(lab)),
    [override, isB, lab],
  );
  const identity = lab?.identity;
  const dayOffset = lab?.dayOffset;
  const state = useMemo(
    () =>
      getPlusState({
        serverRecord,
        storeState,
        override: identity,
        now: getPlusNow(dayOffset, hour + timeSkew),
        accountID,
        isLoaded: isLoaded === true,
      }),
    [
      serverRecord,
      storeState,
      identity,
      dayOffset,
      hour,
      timeSkew,
      accountID,
      isLoaded,
    ],
  );
  const {hasPlus, hasServerPlus} = state;
  const context = useMemo<AccessContext>(
    () => ({isPlanOn, plan, hasPlus, hasServerPlus}),
    [isPlanOn, plan, hasPlus, hasServerPlus],
  );
  const canUse = useCallback(
    (feature: PlusFeature) => canUseFeature(feature, context),
    [context],
  );
  const limitOf = useCallback(
    (feature: PlusLimitFeature) => getLimit(feature, context),
    [context],
  );

  return {isPlanOn, hasPlus, state, plan, canUse, limitOf};
}

export default usePlus;
export type {Plus};
