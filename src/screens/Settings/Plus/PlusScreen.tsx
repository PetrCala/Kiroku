import React, {useEffect} from 'react';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import ScreenWrapper from '@components/ScreenWrapper';
import useNetwork from '@hooks/useNetwork';
import usePlus from '@hooks/usePlus';
import Navigation from '@libs/Navigation/Navigation';
import {hasSubscription, isSettled} from '@libs/Plus/entitlement';
import {getOwnStore} from '@libs/Plus/ownStore';
import ROUTES from '@src/ROUTES';
import PlusMember from './PlusMember';
import PlusOffer from './PlusOffer';
import PlusPageCorner from './PlusPageCorner';
import {getPlusStore} from './plusTexts';
import usePlusPurchase from './usePlusPurchase';

/**
 * Kiroku Plus (docs/premium.md, 9.1): an offer for whoever doesn't have it, and
 * a place of their own for whoever does, or whose subscription the store still
 * holds. While the plan is off only somebody who has it, or once had it, can be
 * here.
 */
function PlusScreen() {
  const {isPlanOn, state} = usePlus();
  const {isOffline} = useNetwork();
  const isMember = hasSubscription(state);
  const isDecided = isSettled(state, isOffline);
  const hasNothingHere = !isPlanOn && isDecided && state.status === 'none';
  // Bought here, so the store on this phone knows what it costs them.
  const isOwnStoreMember = isMember && getPlusStore(state) === getOwnStore();
  const purchase = usePlusPurchase(isMember ? isOwnStoreMember : isPlanOn);

  useEffect(() => {
    if (hasNothingHere) {
      Navigation.goBack(ROUTES.SETTINGS);
    }
  }, [hasNothingHere]);

  if (hasNothingHere) {
    return null;
  }
  if (!isPlanOn && !isDecided) {
    return (
      <ScreenWrapper
        includePaddingTop={false}
        includeSafeAreaPaddingBottom={false}
        shouldShowOfflineIndicator={false}
        testID={PlusScreen.displayName}>
        <FullScreenLoadingIndicator />
        <PlusPageCorner isOffer />
      </ScreenWrapper>
    );
  }
  return isMember ? (
    <PlusMember purchase={purchase} />
  ) : (
    <PlusOffer purchase={purchase} />
  );
}

PlusScreen.displayName = 'PlusScreen';

export default PlusScreen;
