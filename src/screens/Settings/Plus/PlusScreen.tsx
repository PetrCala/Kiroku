import React, {useEffect} from 'react';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import ScreenWrapper from '@components/ScreenWrapper';
import usePlus from '@hooks/usePlus';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import {getOwnStore, getPlusStore} from './plusTexts';
import PlusMember from './PlusMember';
import PlusOffer from './PlusOffer';
import usePlusPurchase from './usePlusPurchase';

/**
 * Kiroku Plus (docs/premium.md, 9.1): an offer for whoever doesn't have it, and
 * a place of their own for whoever does. While the plan is off only somebody
 * who has it, or once had it, can be here.
 */
function PlusScreen() {
  const {isPlanOn, hasPlus, state} = usePlus();
  const {isKnown, status} = state;
  const isMember = hasPlus || status === 'paused';
  const hasNothingHere = !isPlanOn && isKnown && status === 'none';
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
  if (!isPlanOn && !isKnown) {
    return (
      <ScreenWrapper testID={PlusScreen.displayName}>
        <FullScreenLoadingIndicator />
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
