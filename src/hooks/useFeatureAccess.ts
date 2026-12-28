import {useOnyx} from 'react-native-onyx';
import {getFeatureAccess} from '@libs/Entitlements';
import type {FeatureAccess, PremiumFeatureKey} from '@libs/Entitlements';
import {isSettled} from '@libs/Plus/entitlement';
import SupporterUtils from '@libs/SupporterUtils';
import {getCurrentUserSupporterStatus} from '@libs/UserUtils';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';
import useNetwork from './useNetwork';
import usePlus from './usePlus';

/**
 * Resolves a premium feature's access for the current user. Supplies the pure
 * `getFeatureAccess` resolver with Onyx/CONFIG-derived context:
 *
 * - `isSupporter` from `USER_PRIVATE_DATA` (or the dev "Simulate Plus" override).
 * - `isSupporterStatusLoading` from the Onyx `{status}` metadata so a Plus
 *   feature never flashes locked while private data hydrates on cold boot.
 * - `devOverride` from `FEATURE_ACCESS_OVERRIDES`, but ONLY outside production
 *   (the action layer also refuses to write it in prod — two layers).
 *
 * While Kiroku Plus is on, the plan's own table decides instead, in every
 * build. The registry has one feature, and the plan has a row for it.
 */
function useFeatureAccess(feature: PremiumFeatureKey): FeatureAccess {
  const {isPlanOn, canUse, plan, state} = usePlus();
  const {isOffline} = useNetwork();
  const [privateData, privateDataMetadata] = useOnyx(
    ONYXKEYS.USER_PRIVATE_DATA,
    {canBeMissing: true},
  );
  const [overrides] = useOnyx(ONYXKEYS.FEATURE_ACCESS_OVERRIDES, {
    canBeMissing: true,
  });

  const overridesActive = !CONFIG.IS_IN_PRODUCTION;
  const simulateSupporter =
    overridesActive && overrides?.simulateSupporter === true;
  const isSupporter =
    getCurrentUserSupporterStatus(privateData).is_supporter ||
    simulateSupporter;
  const devOverride = overridesActive
    ? overrides?.features?.[feature]
    : undefined;

  if (isPlanOn) {
    const isOpen = canUse('CUSTOM_PALETTE');
    const isFree = plan.features.CUSTOM_PALETTE.treatment === 'free';
    const isDecided = isSettled(state, isOffline);
    return {
      isAvailable: true,
      // Nobody is turned away while the answer to who they are may still come.
      isLocked: !isOpen && isDecided,
      requiresPlus: !isFree,
      tier: isFree ? 'free' : 'plus',
      isResolving: !isOpen && !isDecided,
    };
  }

  return getFeatureAccess(feature, {
    isSupporter,
    isSupporterStatusLoading: privateDataMetadata.status === 'loading',
    devOverride,
    gatesActive: SupporterUtils.arePremiumGatesActive(),
  });
}

export default useFeatureAccess;
